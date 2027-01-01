<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\Channel\EmailSender;
use App\Domain\Messaging\Mail\EmailFailureReason;
use App\Domain\Messaging\Mail\MemberEmailHtml;
use App\Domain\User\Mail\UserMailer;
use App\Enum\AccountMail;
use App\Tests\Double\Messaging\RefusingMailer;
use App\Tests\Double\Messaging\SesMailer;
use DateTimeImmutable;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Version\Version;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mailer\Exception\TransportException;

final class AccountMailFailureReasonTest extends MessagingTestCase
{
    use ClockSensitiveTrait;

    private const string NOW = '2027-03-01 09:00:00';

    private const string ADDRESS = 'ada@example.test';

    private const string PROVIDER_TEXT = 'Found inactive addresses: one@inactive.test, two@inactive.test.';

    private const string OLD_REASON = 'Symfony\Component\Mailer\Exception\TransportException: ' . self::PROVIDER_TEXT;

    private const string MIGRATION = 'DoctrineMigrations\Version20261230150000';

    /** The reasons as they stood when the migration was written. A later one is not added here. */
    private const array REASONS_AT_THE_UPGRADE = [
        'delivery failed',
        'address suppressed',
        'messages stopped',
        'No email address.',
        'code expired',
        'no longer due',
        'no longer in the audience',
        'nothing sends email yet',
        'the event no longer takes it',
        'too late',
        'unregistered type',
        'provider 10',
        'provider 406',
        'provider 429',
        'provider 550',
        'provider 1235',
    ];

    protected function setUp(): void
    {
        self::mockTime(new DateTimeImmutable(self::NOW));
        parent::setUp();
    }

    /** @return iterable<string, array{AccountMail, int, string}> */
    public static function refusals(): iterable
    {
        foreach ([AccountMail::NewDevice, AccountMail::Invitation] as $mail) {
            yield $mail->value . ', an SES code' => [$mail, 429, 'provider 429'];
            yield $mail->value . ', an SMTP code' => [$mail, 550, 'provider 550'];
            yield $mail->value . ', an unknown code' => [$mail, 599, 'delivery failed'];
            yield $mail->value . ', no code' => [$mail, 0, 'delivery failed'];
        }
    }

    #[Test]
    #[DataProvider('refusals')]
    public function aRefusalNamingAddressesKeepsOnlyItsCodeOnEveryAttempt(AccountMail $mail, int $code, string $kept): void
    {
        self::queue($mail);
        self::sender()->through = new EmailSender(new RefusingMailer(new TransportException(self::PROVIDER_TEXT, $code)), 'notices@soirely.test', self::service(MemberEmailHtml::class));

        for ($attempt = 1; $attempt <= 5; ++$attempt) {
            self::makeDue();
            self::runUntilIdle();
            self::assertSame([[5 === $attempt ? 'failed' : 'pending', $attempt, $kept]], self::deliveries());
        }
    }

    /** @return iterable<string, array{MockResponse, string}> */
    public static function passingRefusals(): iterable
    {
        yield 'too many at once' => [SesMailer::refused('TooManyRequestsException', 429), 'provider 429'];
        yield 'a timeout' => [SesMailer::timedOut(), 'delivery failed'];
    }

    #[Test]
    #[DataProvider('passingRefusals')]
    public function aRetrySesAcceptsIsSentOnce(MockResponse $refusal, string $kept): void
    {
        self::queue(AccountMail::NewDevice);
        self::sender()->through = new EmailSender(new SesMailer([$refusal]), 'notices@soirely.test', self::service(MemberEmailHtml::class));

        self::runUntilIdle();
        self::assertSame([['pending', 1, $kept]], self::deliveries());

        self::makeDue();
        self::runUntilIdle();
        self::makeDue();
        self::runUntilIdle();

        self::assertSame([['sent', 2, $kept]], self::deliveries());
        self::assertSame(2, self::sender()->calls);
    }

    /** @return iterable<string, array{bool}> */
    public static function cleanups(): iterable
    {
        yield 'the upgrade' => [true];
        yield 'the nightly job and a restore' => [false];
    }

    #[Test]
    #[DataProvider('cleanups')]
    public function anOlderRecordLosesOnlyItsProviderTextAndASecondRunChangesNothing(bool $upgrade): void
    {
        self::sender()->failuresLeft = 2;
        self::queue(AccountMail::NewDevice);
        self::queue(AccountMail::Invitation);
        self::runUntilIdle();
        self::queue(AccountMail::Ownership);
        self::runUntilIdle();
        self::reason(self::OLD_REASON, AccountMail::NewDevice);
        self::reason(self::OLD_REASON, AccountMail::Invitation);
        self::connection()->executeStatement("UPDATE notification_deliveries SET status = 'failed', attempts = 5, finished_at = '2027-02-10 09:00:00' WHERE type = 'mail.invitation'");
        $before = self::allButTheReason();

        $upgrade ? self::migrate() : self::assertSame('Replaced 2 failure reasons.', self::console('app:erase-email-failure-reasons'));

        self::assertSame($before, self::allButTheReason());
        self::assertSame([['failed', 5, 'delivery failed'], ['pending', 1, 'delivery failed'], ['sent', 1, null]], self::deliveries());

        $first = self::connection()->fetchAllAssociative('SELECT * FROM notification_deliveries ORDER BY id');
        $upgrade ? self::migrate() : self::assertSame('Replaced 0 failure reasons.', self::console('app:erase-email-failure-reasons'));
        self::assertSame($first, self::connection()->fetchAllAssociative('SELECT * FROM notification_deliveries ORDER BY id'));
    }

    /** @return iterable<string, array{string, string}> */
    public static function olderReasons(): iterable
    {
        $smtp = 'Symfony\Component\Mailer\Exception\UnexpectedResponseException: Expected response code "250/251/252" but got code "%1$d", with message "%1$d no such user: ada@example.test".';
        $postmark = 'Symfony\Component\Mailer\Exception\HttpTransportException: Unable to send an email: ' . self::PROVIDER_TEXT . ' (code %d).';
        $ses = 'Symfony\Component\Mailer\Exception\TransportException: SES refused the email: %s.';

        yield 'an SMTP refusal' => [Str\format($smtp, 550), 'provider 550'];
        yield 'an SMTP code not listed' => [Str\format($smtp, 599), 'delivery failed'];
        yield 'a Postmark refusal' => [Str\format($postmark, 406), 'provider 406'];
        yield 'a Postmark code not listed' => [Str\format($postmark, 599), 'delivery failed'];
        yield 'SES, too many at once' => [Str\format($ses, 'TooManyRequestsException'), 'provider 429'];
        yield 'SES, a name that gives no status' => [Str\format($ses, 'no code'), 'delivery failed'];
        yield 'a number inside other text' => ['RuntimeException: 550 ada@example.test (code 550)', 'delivery failed'];
        yield 'an exception alone' => ['RuntimeException', 'delivery failed'];
    }

    #[Test]
    #[DataProvider('olderReasons')]
    public function theUpgradeKeepsTheCodeAnOlderReasonGives(string $older, string $kept): void
    {
        self::sender()->failuresLeft = 1;
        self::queue(AccountMail::NewDevice);
        self::runUntilIdle();
        self::reason($older, AccountMail::NewDevice);

        self::migrate();

        self::assertSame([['pending', 1, $kept]], self::deliveries());
    }

    #[Test]
    public function everyAllowedReasonStaysAsItWas(): void
    {
        self::queue(AccountMail::NewDevice);

        foreach (self::REASONS_AT_THE_UPGRADE as $reason) {
            self::reason($reason, AccountMail::NewDevice);
            self::migrate();
            self::assertSame([['pending', 0, $reason]], self::deliveries());
        }

        foreach (EmailFailureReason::all() as $reason) {
            self::reason($reason, AccountMail::NewDevice);
            self::console('app:erase-email-failure-reasons');
            self::assertSame([['pending', 0, $reason]], self::deliveries());
        }
    }

    #[Test]
    public function aRecordDueForErasureStillGoesByItsOwnClockAfterTheCleanup(): void
    {
        self::sender()->failuresLeft = 2;
        self::queue(AccountMail::NewDevice);
        self::queue(AccountMail::Invitation);
        self::runUntilIdle();
        self::connection()->executeStatement('UPDATE notification_deliveries SET last_error = :old', ['old' => self::OLD_REASON]);
        self::connection()->executeStatement("UPDATE notification_deliveries SET status = 'failed', attempts = 5, finished_at = '2027-01-10 09:00:00' WHERE type = 'mail.invitation'");
        self::connection()->executeStatement("UPDATE scheduled_notifications SET finished_at = '2027-01-10 09:00:00' WHERE type = 'mail.invitation'");

        self::migrate();
        self::assertSame('Erased 1 account emails.', self::console('app:erase-account-mail'));

        self::assertSame([['pending', 1, 'delivery failed']], self::deliveries());
        self::assertSame(1, self::rowCount('SELECT COUNT(*) FROM scheduled_notifications'));
    }

    private static function queue(AccountMail $mail): void
    {
        self::connection()->transactional(static fn () => self::service(UserMailer::class)->send($mail, self::ADDRESS, 'en', 'newDevice.subject', ['Body.']));
    }

    private static function reason(string $reason, AccountMail $mail): void
    {
        self::connection()->executeStatement('UPDATE notification_deliveries SET last_error = :reason WHERE type = :type', ['reason' => $reason, 'type' => $mail->typeName()]);
    }

    private static function makeDue(): void
    {
        self::connection()->executeStatement("UPDATE notification_deliveries SET next_attempt_at = :now WHERE status = 'pending'", ['now' => self::NOW]);
    }

    /** @return list<array{string, int, ?string}> */
    private static function deliveries(): array
    {
        return Type\vec(Type\shape([Type\string(), Type\int(), Type\nullable(Type\string())]))->coerce(self::connection()->fetchAllNumeric('SELECT status, attempts, last_error FROM notification_deliveries ORDER BY type'));
    }

    /** @return list<string> */
    private static function allButTheReason(): array
    {
        return Type\vec(Type\string())->coerce(self::connection()->fetchFirstColumn("SELECT to_jsonb(d) - 'last_error' FROM notification_deliveries d ORDER BY id"));
    }

    private static function console(string $command): string
    {
        $tester = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find($command));
        self::assertSame(Command::SUCCESS, $tester->execute([]));

        return Str\trim($tester->getDisplay());
    }

    private static function migrate(): void
    {
        $factory = self::serviceById('doctrine.migrations.dependency_factory', DependencyFactory::class);
        $migration = $factory->getMigrationRepository()->getMigration(new Version(self::MIGRATION))->getMigration();
        $first = Iter\count($migration->getSql());
        $migration->up(new Schema());

        foreach (Vec\drop($migration->getSql(), $first) as $query) {
            self::connection()->executeStatement($query->getStatement());
        }
    }
}
