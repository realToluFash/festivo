<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\AccountMail\AccountMailEraser;
use App\Domain\Messaging\EmailSuppressions;
use App\Domain\Messaging\MailDeliveryRates;
use App\Domain\Messaging\NotificationScheduler;
use App\Domain\Messaging\Webhook\MailWebhook;
use App\Domain\User\Mail\MailCode;
use App\Domain\User\Mail\MailTiming;
use App\Domain\User\Mail\UserMailer;
use App\Enum\AccountMail;
use App\Enum\MailProviderReport;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\File;
use Psl\Str;
use Psl\Type;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;

final class AccountMailErasureTest extends MessagingTestCase
{
    use ClockSensitiveTrait;

    private const string QUEUED = '2027-03-01 03:00:00';

    private const string ENDED = '2027-03-01 03:57:01';

    private const string ADDRESS = 'ada@example.test';

    /** @return iterable<string, array{string}> */
    public static function outcomes(): iterable
    {
        yield 'handed to the provider' => ['sent'];
        yield 'out of retries' => ['failed'];
        yield 'a code past its expiry' => ['code expired'];
        yield 'a code a newer one replaced' => ['superseded'];
        yield 'to a suppressed address' => ['address suppressed'];
        yield 'too late' => ['too late'];
        yield 'taken back by its key' => ['cancelled by key'];
    }

    #[Test]
    #[DataProvider('outcomes')]
    public function itGoesInsideThirtyDaysOfItsOutcomeEvenWhenOneNightFails(string $outcome): void
    {
        $this->ended($outcome);
        self::assertSame(1, self::copies(), 'names no organisation and no event');

        $this->runAt('2027-03-29 03:57:00');
        self::assertSame(1, self::copies(), 'a second short of 28 days');

        $this->runAt('2027-03-30 03:57:00');
        self::assertSame(0, self::copies(), 'the last run but one before the 30 days are up');
        self::assertSame(0, self::rowCount('SELECT COUNT(*) FROM notification_deliveries'));
    }

    #[Test]
    public function oneStillWaitingOrBeingRetriedIsKeptHoweverOldAndGoesOut(): void
    {
        self::mockTime(new DateTimeImmutable(self::QUEUED));
        self::sender()->failuresLeft = 1;
        self::queue(AccountMail::Ownership);
        self::runUntilIdle();
        self::queue(AccountMail::TrialEnding, new MailTiming(new DateTimeImmutable('2027-05-01 09:00:00'), 'trial-ending:1', new DateTimeImmutable('2027-05-04 09:00:00')));

        self::assertStringContainsString('Erased 0 account emails.', $this->runAt('2027-04-30 03:57:00'));
        self::assertSame(2, self::copies());

        self::mockTime(new DateTimeImmutable('2027-05-01 09:00:00'));
        self::runUntilIdle();
        self::assertCount(2, self::sender()->sent);
    }

    #[Test]
    public function theFirstRunTakesTheBacklogInBatchesAndASecondTakesNothing(): void
    {
        self::mockTime(new DateTimeImmutable('2026-11-01 12:00:00'));
        foreach ([1, 2, 3] as $_) {
            self::queue(AccountMail::NewDevice);
        }
        self::runUntilIdle();
        self::mockTime(new DateTimeImmutable('2027-02-20 12:00:00'));
        self::queue(AccountMail::NewDevice);
        self::runUntilIdle();

        self::mockTime(new DateTimeImmutable(self::ENDED));
        self::assertSame(3, self::service(AccountMailEraser::class)->eraseDue(2));
        self::assertSame(1, self::copies(), 'the recent one stays');
        self::assertSame(0, self::service(AccountMailEraser::class)->eraseDue(2));
        self::assertSame(1, self::copies());
    }

    #[Test]
    public function aLateReportNeitherRestartsTheClockNorBringsTheCopyBack(): void
    {
        $this->ended('sent');
        $delivery = Type\string()->coerce(self::scalar('SELECT id FROM notification_deliveries'));

        self::mockTime(new DateTimeImmutable('2027-03-20 12:00:00'));
        self::report('Delivery', $delivery);
        self::assertSame('delivered', self::scalar('SELECT provider_report FROM notification_deliveries'));
        $this->runAt('2027-03-30 03:57:00');
        self::assertSame(0, self::copies());

        self::report('Bounce', $delivery);
        self::runUntilIdle();
        self::assertSame([0, 0], [self::copies(), self::rowCount('SELECT COUNT(*) FROM notification_deliveries')]);
        self::assertCount(1, self::sender()->sent);
        self::assertTrue(self::service(EmailSuppressions::class)->isSuppressed(self::ADDRESS), 'the bounce still counts');

        $this->runAt('2028-03-30 03:57:00');
        self::assertTrue(self::service(EmailSuppressions::class)->isSuppressed(self::ADDRESS), 'on its own retention');
    }

    #[Test]
    public function theDaysRatesReadTheSameAfterTheRun(): void
    {
        $this->ended('sent');
        self::mockTime(new DateTimeImmutable('2027-03-30 03:00:00'));
        self::queue(AccountMail::NewDevice);
        self::runUntilIdle();
        $before = self::service(MailDeliveryRates::class)->check();
        self::assertSame(1, $before['sent']);

        $this->runAt('2027-03-30 03:57:00');

        self::assertSame($before, self::service(MailDeliveryRates::class)->check());
    }

    #[Test]
    public function anotherKindOfMessageIsNotTouched(): void
    {
        $this->ended('sent');
        self::connection()->executeStatement("UPDATE scheduled_notifications SET type = 'guest_message'");

        $this->runAt('2028-03-01 03:57:00');

        self::assertSame(1, self::copies());
    }

    #[Test]
    public function theJobRunsEveryDay(): void
    {
        self::assertContains(
            '57 3 * * * php /app/bin/console app:erase-account-mail --no-interaction',
            Str\split(File\read(__DIR__ . '/../../../config/crontab'), "\n"),
        );
    }

    private function ended(string $outcome): void
    {
        self::mockTime(new DateTimeImmutable(self::QUEUED));
        $timing = new MailTiming(new DateTimeImmutable(self::ENDED), 'trial-ending:1', new DateTimeImmutable('2027-03-01 03:57:00'));

        if ('address suppressed' === $outcome) {
            self::service(EmailSuppressions::class)->suppress(self::ADDRESS, MailProviderReport::Bounced);
        }
        if ('failed' === $outcome) {
            self::sender()->failuresLeft = 5;
        }

        match ($outcome) {
            'code expired', 'superseded' => self::queue(AccountMail::VerificationCode, code: new MailCode('111111', 10)),
            'too late', 'cancelled by key' => self::queue(AccountMail::TrialEnding, $timing),
            default => self::queue(AccountMail::Ownership),
        };

        if ('failed' === $outcome) {
            for ($attempt = 1; $attempt <= 4; ++$attempt) {
                self::runUntilIdle();
                self::connection()->executeStatement("UPDATE notification_deliveries SET next_attempt_at = '2027-03-01 03:00:00'");
            }
        }

        self::mockTime(new DateTimeImmutable(self::ENDED));
        match ($outcome) {
            'cancelled by key' => self::service(NotificationScheduler::class)->cancel('trial-ending:1'),
            'superseded' => self::queue(AccountMail::VerificationCode, code: new MailCode('222222', 10)),
            default => self::runUntilIdle(),
        };

        if ('superseded' === $outcome) {
            self::connection()->executeStatement("DELETE FROM scheduled_notifications WHERE payload::text LIKE '%222222%'");
        }

        self::assertSame($outcome, match ($outcome) {
            'cancelled by key' => self::scalar('SELECT outcome FROM scheduled_notifications'),
            'sent', 'failed', 'superseded' => self::scalar('SELECT status FROM notification_deliveries'),
            default => self::scalar('SELECT last_error FROM notification_deliveries'),
        });
    }

    private static function queue(AccountMail $mail, ?MailTiming $timing = null, ?MailCode $code = null): void
    {
        self::connection()->transactional(static fn () => self::service(UserMailer::class)->send($mail, self::ADDRESS, 'en', 'newDevice.subject', ['Body.'], code: $code, timing: $timing));
    }

    private static function report(string $kind, string $delivery): void
    {
        self::service(MailWebhook::class)->receive(['RecordType' => $kind, 'Type' => 'HardBounce', 'Email' => self::ADDRESS, 'Metadata' => ['delivery' => $delivery]]);
    }

    private static function copies(): int
    {
        return self::rowCount('SELECT COUNT(*) FROM scheduled_notifications');
    }

    private function runAt(string $at): string
    {
        self::mockTime(new DateTimeImmutable($at));
        $tester = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find('app:erase-account-mail'));
        self::assertSame(Command::SUCCESS, $tester->execute([]));

        return $tester->getDisplay();
    }
}
