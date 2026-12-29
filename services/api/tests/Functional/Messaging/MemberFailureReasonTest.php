<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Budget\Reminder\PaymentReminder;
use App\Domain\Budget\Reminder\PaymentReminders;
use App\Domain\Enquiry\Consultation\ConsultationNotice;
use App\Domain\Enquiry\Consultation\ConsultationReminder;
use App\Domain\Messaging\Channel\EmailSender;
use App\Domain\Messaging\Mail\MemberEmailHtml;
use App\Domain\Messaging\MemberNotices\MemberEmailFailureReason;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\User\Mail\UserMailer;
use App\Entity\Consultation;
use App\Entity\Enquiry;
use App\Entity\Membership;
use App\Entity\ScheduledPayment;
use App\Entity\User;
use App\Entity\Vendor;
use App\Entity\VendorEngagement;
use App\Enum\AccountMail;
use App\Enum\ConsultationHow;
use App\Enum\MailEventKind;
use App\Enum\Permission;
use App\Enum\SeededRole;
use App\Enum\VendorCategory;
use App\Tests\Double\Messaging\RefusingMailer;
use App\Tests\Double\Messaging\SesMailer;
use App\Tests\Traits\ReportsMail;
use DateTimeImmutable;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Version\Version;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\File;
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

final class MemberFailureReasonTest extends MessagingTestCase
{
    use ClockSensitiveTrait;
    use ReportsMail;

    private const string NOW = '2027-03-01 09:00:00';

    private const string PROVIDER_TEXT = 'You tried to send to recipients that have been marked as inactive. Found inactive addresses: one@inactive.test, two@inactive.test.';

    private const string OLD_REASON = 'Symfony\Component\Mailer\Exception\TransportException: ' . self::PROVIDER_TEXT;

    private const string MIGRATION = 'DoctrineMigrations\Version20261228090000';

    /** The reasons as they stood when the migration was written. A later one is not added here. */
    private const array REASONS_AT_THE_UPGRADE = [
        'delivery failed',
        'address suppressed',
        'No email address.',
        'code expired',
        'no longer due',
        'no longer in the audience',
        'nothing sends email yet',
        'the event no longer takes it',
        'too late',
        'unregistered type',
        'provider 10',
        'provider 100',
        'provider 300',
        'provider 400',
        'provider 401',
        'provider 402',
        'provider 403',
        'provider 405',
        'provider 406',
        'provider 409',
        'provider 410',
        'provider 411',
        'provider 412',
        'provider 413',
        'provider 429',
        'provider 1235',
        'provider 421',
        'provider 450',
        'provider 451',
        'provider 452',
        'provider 454',
        'provider 500',
        'provider 501',
        'provider 502',
        'provider 503',
        'provider 504',
        'provider 530',
        'provider 534',
        'provider 535',
        'provider 538',
        'provider 550',
        'provider 551',
        'provider 552',
        'provider 553',
        'provider 554',
        'provider 555',
    ];

    private User $leader;

    private SesMailer $ses;

    protected function setUp(): void
    {
        self::mockTime(new DateTimeImmutable(self::NOW));
        parent::setUp();
        $this->leader = $this->member('leader', SeededRole::Admin);
    }

    /** @return iterable<string, array{string, int, string}> */
    public static function refusals(): iterable
    {
        foreach ([PaymentReminder::NAME, ConsultationReminder::NAME, ConsultationNotice::NAME] as $type) {
            yield $type . ', a recognised code' => [$type, 429, 'provider 429'];
            yield $type . ', an unknown code' => [$type, 599, 'delivery failed'];
            yield $type . ', no code' => [$type, 0, 'delivery failed'];
        }
    }

    #[Test]
    #[DataProvider('refusals')]
    public function aRefusalNamingAddressesKeepsOnlyItsCodeOnEveryAttempt(string $type, int $code, string $kept): void
    {
        $this->queue($type);
        self::sender()->through = new EmailSender(new RefusingMailer(new TransportException(self::PROVIDER_TEXT, $code)), 'notices@soirely.test', self::service(MemberEmailHtml::class));

        self::runUntilIdle();
        self::assertSame([['pending', 1, $kept]], $this->leadersEmail($type));

        for ($attempt = 2; $attempt <= 5; ++$attempt) {
            self::makeDue();
            self::runUntilIdle();
        }

        self::assertSame([['failed', 5, $kept]], $this->leadersEmail($type));
        self::assertSame(0, self::rowCount("SELECT COUNT(*) FROM notification_deliveries WHERE last_error LIKE '%@%'"));
    }

    #[Test]
    public function aRefusalFromSesIsRetriedAndEndsFailed(): void
    {
        $this->queue(PaymentReminder::NAME);
        $this->onSes(Vec\fill(5, SesMailer::refused('TooManyRequestsException', 429)));

        for ($attempt = 1; $attempt <= 5; ++$attempt) {
            self::makeDue();
            self::runUntilIdle();
            self::assertSame([[5 === $attempt ? 'failed' : 'pending', $attempt, 'provider 429']], $this->leadersEmail(PaymentReminder::NAME));
        }

        self::makeDue();
        self::runUntilIdle();
        self::assertSame(5, self::sender()->calls);
    }

    /** @return iterable<string, array{MockResponse, string}> */
    public static function passingRefusals(): iterable
    {
        yield 'too many at once' => [SesMailer::refused('TooManyRequestsException', 429), 'provider 429'];
        yield 'a timeout' => [SesMailer::timedOut(), 'delivery failed'];
    }

    #[Test]
    #[DataProvider('passingRefusals')]
    public function aRetrySesAcceptsIsSentAndNeverTriedAgain(MockResponse $refusal, string $kept): void
    {
        $this->queue(PaymentReminder::NAME);
        $this->onSes([$refusal]);

        self::runUntilIdle();
        self::assertSame([['pending', 1, $kept]], $this->leadersEmail(PaymentReminder::NAME));

        self::makeDue();
        self::runUntilIdle();
        self::makeDue();
        self::runUntilIdle();

        self::assertSame('sent', $this->leadersEmail(PaymentReminder::NAME)[0][0]);
        self::assertSame(2, self::sender()->calls);
    }

    #[Test]
    #[TestWith([MailEventKind::HardBounce])]
    #[TestWith([MailEventKind::Complaint])]
    public function aNoticeThatBouncesOrIsReportedStopsLaterNoticesAndNoSignInCode(MailEventKind $kind): void
    {
        $address = $this->leader->getPrimaryEmailAddress()?->getAddress() ?? self::fail('no address');
        $this->queue(ConsultationNotice::NAME);
        $this->onSes([]);
        self::runUntilIdle();
        self::assertSame('sent', $this->leadersEmail(ConsultationNotice::NAME)[0][0]);
        $delivery = Type\string()->coerce(self::connection()->fetchOne("SELECT id FROM notification_deliveries WHERE type = :type AND recipient_id = :leader AND channel = 'email'", ['type' => ConsultationNotice::NAME, 'leader' => $this->leader->getId()->toRfc4122()]));

        self::reportMail($kind, $delivery, $address);
        $this->queue(PaymentReminder::NAME);
        self::queueCode($address);
        self::runUntilIdle();

        self::assertSame(['cancelled', 'address suppressed'], [$this->leadersEmail(PaymentReminder::NAME)[0][0], $this->leadersEmail(PaymentReminder::NAME)[0][2]]);
        $toLeader = Vec\filter($this->ses->sent, static fn (array $sent): bool => [$address] === $sent['to']);
        self::assertSame(['notifications', 'account'], Vec\map($toLeader, static fn (array $sent): ?string => $sent['set']));
    }

    #[Test]
    public function aRetryThatGoesTakesOldProviderTextWithIt(): void
    {
        $this->queue(PaymentReminder::NAME);
        self::sender()->failuresLeft = 100;
        self::runUntilIdle();
        self::connection()->executeStatement('UPDATE notification_deliveries SET last_error = :old WHERE last_error IS NOT NULL', ['old' => self::OLD_REASON]);
        self::sender()->failuresLeft = 0;

        self::makeDue();
        self::runUntilIdle();

        self::assertSame([['sent', 2, 'delivery failed']], $this->leadersEmail(PaymentReminder::NAME));
    }

    #[Test]
    public function aMemberNoLongerInTheAudienceKeepsTheWorkersOwnWords(): void
    {
        $this->queue(PaymentReminder::NAME);
        self::sender()->failuresLeft = 100;
        self::runUntilIdle();
        self::connection()->executeStatement("UPDATE memberships SET status = 'left_or_removed' WHERE user_id = :leader", ['leader' => $this->leader->getId()->toRfc4122()]);

        self::makeDue();
        self::runUntilIdle();

        self::assertSame([['cancelled', 1, 'no longer in the audience']], $this->leadersEmail(PaymentReminder::NAME));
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
        $this->queue(PaymentReminder::NAME);
        $this->queue(ConsultationReminder::NAME);
        $this->queue(ConsultationNotice::NAME);
        self::sender()->failuresLeft = 100;
        self::runUntilIdle();
        self::reason(PaymentReminder::NAME, self::OLD_REASON);
        self::reason(ConsultationReminder::NAME, self::OLD_REASON);
        self::reason(ConsultationNotice::NAME, 'provider 406');
        self::connection()->executeStatement(
            "UPDATE notification_deliveries SET status = 'failed', attempts = 5, finished_at = '2026-11-01 09:00:00' WHERE type = :type AND channel = 'email'",
            ['type' => PaymentReminder::NAME],
        );
        self::connection()->executeStatement("UPDATE notification_deliveries SET recipient_kind = 'person' WHERE type = :type AND recipient_id = :owner AND channel = 'email'", ['type' => PaymentReminder::NAME, 'owner' => $this->owner->getId()->toRfc4122()]);
        $before = self::allButTheReason();

        $upgrade ? self::migrate() : self::assertSame('Replaced 2 failure reasons.', self::erase());

        self::assertSame($before, self::allButTheReason());
        self::assertSame([['failed', 5, 'delivery failed']], $this->leadersEmail(PaymentReminder::NAME));
        self::assertSame([['pending', 1, 'delivery failed']], $this->leadersEmail(ConsultationReminder::NAME));
        self::assertSame([['pending', 1, 'provider 406']], $this->leadersEmail(ConsultationNotice::NAME));
        self::assertSame(self::OLD_REASON, self::scalar("SELECT last_error FROM notification_deliveries WHERE recipient_kind = 'person' AND type = :type", ['type' => PaymentReminder::NAME]), 'an account email is not a member notice');

        $first = self::connection()->fetchAllAssociative('SELECT * FROM notification_deliveries ORDER BY id');
        $upgrade ? self::migrate() : self::assertSame('Replaced 0 failure reasons.', self::erase());
        self::assertSame($first, self::connection()->fetchAllAssociative('SELECT * FROM notification_deliveries ORDER BY id'));
    }

    #[Test]
    public function theUpgradeLeavesEveryReasonOfItsDayAsItWas(): void
    {
        $this->queue(ConsultationNotice::NAME);
        self::sender()->failuresLeft = 100;
        self::runUntilIdle();

        foreach (self::REASONS_AT_THE_UPGRADE as $reason) {
            self::reason(ConsultationNotice::NAME, $reason);
            self::migrate();
            self::assertSame([['pending', 1, $reason]], $this->leadersEmail(ConsultationNotice::NAME));
        }
    }

    #[Test]
    public function theNightlyJobLeavesEveryAllowedReasonAsItWas(): void
    {
        $this->queue(ConsultationNotice::NAME);
        self::sender()->failuresLeft = 100;
        self::runUntilIdle();

        foreach (MemberEmailFailureReason::all() as $reason) {
            self::reason(ConsultationNotice::NAME, $reason);
            self::erase();
            self::assertSame([['pending', 1, $reason]], $this->leadersEmail(ConsultationNotice::NAME));
        }
    }

    #[Test]
    public function theJobRunsEveryDay(): void
    {
        self::assertContains(
            '48 3 * * * php /app/bin/console app:erase-member-failure-reasons --no-interaction',
            Str\split(File\read(__DIR__ . '/../../../config/crontab'), "\n"),
        );
    }

    /** @param list<MockResponse> $answers the leader's email alone is sent, so each is one attempt at it */
    private function onSes(array $answers): void
    {
        self::worker()->step();
        self::connection()->executeStatement('DELETE FROM notification_deliveries WHERE recipient_id <> :leader', ['leader' => $this->leader->getId()->toRfc4122()]);
        $this->ses = new SesMailer($answers);
        self::sender()->through = new EmailSender($this->ses, 'notices@soirely.test', self::service(MemberEmailHtml::class));
    }

    private function queue(string $type): void
    {
        if (PaymentReminder::NAME === $type) {
            $event = $this->event('2027-09-01');
            $vendor = new Vendor($this->organisation, 'Lens & Light', VendorCategory::Photography);
            $engagement = new VendorEngagement($event, $vendor);
            $payment = new ScheduledPayment($engagement, 'Deposit', 500_000, new DateTimeImmutable('2027-03-05'));
            foreach ([$vendor, $engagement, $payment] as $row) {
                self::em()->persist($row);
            }
            self::em()->flush();
            $audience = Audience::membersOfEvent($this->organisation->getId(), $event->getId(), Permission::BudgetManage);
            self::scheduler()->schedule($type, $type, $type, Trigger::at(new DateTimeImmutable(self::NOW)), $audience, ['paymentId' => $payment->getId()->toRfc4122(), 'kind' => PaymentReminders::COMING_DUE], $event);

            return;
        }

        $now = new DateTimeImmutable(self::NOW);
        $enquiry = new Enquiry($this->organisation, 'Lucia Client', $this->owner, $now);
        $membership = self::em()->getRepository(Membership::class)->findOneBy(['user' => $this->leader]) ?? self::fail('no membership');
        $consultation = new Consultation($enquiry, $now->modify('+1 hour'), 'Europe/London', 60, ConsultationHow::VideoCall, $membership, $this->owner, $now);
        self::em()->persist($enquiry);
        self::em()->persist($consultation);
        self::em()->flush();
        $payload = ConsultationReminder::NAME === $type
            ? ConsultationReminder::payload($consultation, $this->leader)
            : ConsultationNotice::payload($consultation, ConsultationNotice::CANCELLED, $this->owner, $this->leader);
        self::scheduler()->schedule($type, $type, $type, Trigger::at($now), Audience::members($this->organisation->getId(), [$this->leader->getId()]), $payload);
    }

    /** @return list<array{string, int, ?string}> */
    private function leadersEmail(string $type): array
    {
        return Type\vec(Type\shape([Type\string(), Type\int(), Type\nullable(Type\string())]))->coerce(self::connection()->fetchAllNumeric(
            "SELECT status, attempts, last_error FROM notification_deliveries WHERE type = :type AND recipient_id = :leader AND channel = 'email'",
            ['type' => $type, 'leader' => $this->leader->getId()->toRfc4122()],
        ));
    }

    private static function reason(string $type, string $reason): void
    {
        self::connection()->executeStatement("UPDATE notification_deliveries SET last_error = :reason WHERE type = :type AND channel = 'email'", ['reason' => $reason, 'type' => $type]);
    }

    private static function queueCode(string $address): void
    {
        self::connection()->transactional(static fn () => self::service(UserMailer::class)->send(AccountMail::VerificationCode, $address, 'en', 'newDevice.subject', ['123456']));
    }

    private static function makeDue(): void
    {
        self::connection()->executeStatement("UPDATE notification_deliveries SET next_attempt_at = :now WHERE status = 'pending'", ['now' => self::NOW]);
    }

    /** @return list<string> */
    private static function allButTheReason(): array
    {
        return Type\vec(Type\string())->coerce(self::connection()->fetchFirstColumn("SELECT to_jsonb(d) - 'last_error' FROM notification_deliveries d ORDER BY id"));
    }

    private static function erase(): string
    {
        $tester = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find('app:erase-member-failure-reasons'));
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
