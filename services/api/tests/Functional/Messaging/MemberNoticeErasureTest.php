<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Billing\BillingStatusNotice;
use App\Domain\Billing\Meter\UsageWarningNotice;
use App\Domain\Billing\Support\Mail\SupportOverrideNotice;
use App\Domain\Budget\Reminder\PaymentReminder;
use App\Domain\Enquiry\Consultation\ConsultationNotice;
use App\Domain\Enquiry\Consultation\ConsultationNotices;
use App\Domain\Messaging\MemberNotices\MemberNoticeEraser;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\Webhook\MailWebhook;
use App\Domain\Organisation\SignInRules\SignInRulesNotice;
use App\Domain\Staff\Absence\ShiftAbsenceNotice;
use App\Entity\Consultation;
use App\Entity\Enquiry;
use App\Entity\Event;
use App\Entity\SupportOverride;
use App\Entity\User;
use App\Enum\ConsultationHow;
use App\Enum\Permission;
use App\Enum\PlanFeature;
use App\Enum\SeededRole;
use App\Enum\SubscriptionStatus;
use App\Enum\UsageKind;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\File;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;

final class MemberNoticeErasureTest extends MessagingTestCase
{
    use ClockSensitiveTrait;

    private const string SENT = '2027-03-01 09:00:00';

    private const string DAY_BEFORE = '2027-03-29 03:58:00';

    private const string DUE = '2027-03-30 03:58:00';

    protected function setUp(): void
    {
        self::mockTime(new DateTimeImmutable(self::SENT));
        parent::setUp();
    }

    /** @return iterable<string, array{string}> */
    public static function outcomes(): iterable
    {
        yield 'handed over' => ['sent'];
        yield 'out of retries' => ['failed'];
        yield 'cancelled' => ['cancelled'];
    }

    #[Test]
    #[DataProvider('outcomes')]
    public function aConsultationNoticeLosesWhoActedAndKeepsTheRest(string $outcome): void
    {
        $leader = $this->member('leader', SeededRole::Admin);
        $consultation = $this->consultation();
        $this->consultationNotice($consultation, $leader);
        $this->end($outcome, ConsultationNotice::NAME);

        self::runAt(self::DAY_BEFORE);
        self::assertSame(['OWNER', $this->owner->getId()->toRfc4122()], [self::payload(ConsultationNotice::NAME)['by'], self::payload(ConsultationNotice::NAME)['byId']]);

        self::runAt(self::DUE);
        self::assertSame(
            ['kind' => ConsultationNotice::CANCELLED, 'leaderId' => $leader->getId()->toRfc4122(), 'consultationId' => $consultation->getId()->toRfc4122()],
            self::payload(ConsultationNotice::NAME),
        );
        self::assertStringContainsString('Erased 0 names and 0 delivery records.', self::runAt(self::DUE), 'nothing is left to erase');
    }

    #[Test]
    public function aConsultationNoticeWhoseNameWentBeforeRolloutLosesTheAccountToo(): void
    {
        $this->consultationNotice($this->consultation(), $this->member('leader', SeededRole::Admin));
        self::runUntilIdle();
        self::connection()->executeStatement("UPDATE scheduled_notifications SET payload = payload - 'by' WHERE type = :type", ['type' => ConsultationNotice::NAME]);

        self::runAt(self::DUE);

        self::assertArrayNotHasKey('byId', self::payload(ConsultationNotice::NAME));
    }

    #[Test]
    public function aShiftAbsenceLosesTheWorkersName(): void
    {
        $event = $this->event('2027-03-06');
        $this->absence($event);
        self::runUntilIdle();

        self::runAt(self::DUE);

        $kept = self::payload(ShiftAbsenceNotice::NAME);
        self::assertArrayNotHasKey('name', $kept);
        self::assertSame([$event->getId()->toRfc4122(), 'Bartender', true], [$kept['eventId'], $kept['job'], $kept['cant']]);
    }

    #[Test]
    public function oneStillBeingRetriedKeepsItsNameAndGoes(): void
    {
        $this->consultationNotice($this->consultation(), $this->member('leader', SeededRole::Admin));
        self::sender()->failuresLeft = 1;
        self::runUntilIdle();
        self::connection()->executeStatement("UPDATE notification_deliveries SET next_attempt_at = '2027-04-30 09:00:00' WHERE status = 'pending'");

        self::runAt('2027-04-30 03:58:00');
        self::assertSame('OWNER', self::payload(ConsultationNotice::NAME)['by']);

        self::mockTime(new DateTimeImmutable('2027-04-30 09:00:00'));
        self::runUntilIdle();
        self::assertStringContainsString('OWNER', self::sender()->sent[0]['notification']->subject);

        self::runAt('2027-05-27 03:58:00');
        self::assertSame('OWNER', self::payload(ConsultationNotice::NAME)['by'], 'counted from the last attempt');
        self::runAt('2027-05-29 03:58:00');
        self::assertArrayNotHasKey('by', self::payload(ConsultationNotice::NAME));
    }

    #[Test]
    public function deletingTheEnquiryStillClearsTheBellAfterTheNameHasGone(): void
    {
        $consultation = $this->consultation();
        $this->consultationNotice($consultation, $this->member('leader', SeededRole::Admin));
        self::runUntilIdle();
        self::runAt(self::DUE);
        self::assertSame(1, self::rowCount('SELECT COUNT(*) FROM notification_items'), 'the bell keeps its own 90 days');

        self::service(ConsultationNotices::class)->takeFromBells([$consultation]);

        self::assertSame(0, self::rowCount('SELECT COUNT(*) FROM notification_items'));
    }

    #[Test]
    #[DataProvider('outcomes')]
    public function billingAndUsageWarningsLoseTheirDeliveriesAndKeepTheirRow(string $outcome): void
    {
        $this->billingWarnings();
        $this->end($outcome, BillingStatusNotice::NAME, UsageWarningNotice::NAME);
        $rows = self::warningRows();
        self::assertCount(2, $rows);

        self::runAt(self::DAY_BEFORE);
        self::assertSame('cancelled' === $outcome ? 0 : 3, self::deliveries());

        self::runAt(self::DUE);
        self::assertSame(0, self::deliveries());
        self::assertSame($rows, self::warningRows());
        self::assertStringNotContainsString($this->ownersAddress(), Json\encode($rows));
        self::assertStringNotContainsString($this->owner->getId()->toRfc4122(), Json\encode($rows));
        self::assertSame('sent' === $outcome || 'failed' === $outcome ? 1 : 0, self::rowCount('SELECT COUNT(*) FROM notification_items'));
    }

    #[Test]
    public function aLateReportNeitherRestartsTheClockNorBringsADeliveryBack(): void
    {
        $this->billingWarnings();
        self::runUntilIdle();
        $delivery = Type\string()->coerce(self::scalar("SELECT id FROM notification_deliveries WHERE type = 'billing.status'"));

        self::mockTime(new DateTimeImmutable('2027-03-28 12:00:00'));
        $this->report('Delivery', $delivery);
        self::assertSame('delivered', self::scalar('SELECT provider_report FROM notification_deliveries WHERE id = :id', ['id' => $delivery]));
        self::runAt(self::DUE);
        self::assertSame(0, self::deliveries());

        $this->report('Bounce', $delivery);
        self::runUntilIdle();
        self::assertSame(0, self::deliveries());
        self::assertCount(2, self::sender()->sent);
    }

    #[Test]
    public function theSecurityEmailsOutsideAccountMailGoWhole(): void
    {
        $agent = $this->account('agent');
        $override = new SupportOverride($this->organisation, null, PlanFeature::GuestDataDeletion, null, new DateTimeImmutable('2027-04-20'), $agent, 'A claim.', new DateTimeImmutable(self::SENT));
        self::em()->persist($override);
        self::em()->flush();
        $to = Audience::members($this->organisation->getId(), [$this->owner->getId()]);
        $now = new DateTimeImmutable(self::SENT);
        self::scheduler()->schedule(SignInRulesNotice::NAME, 'rules', 'rules', Trigger::at($now), $to, SignInRulesNotice::payload(SignInRulesNotice::CHANGED, $this->organisation, $agent, ['providerOnly' => [false, true]], $now, null));
        self::scheduler()->schedule(SupportOverrideNotice::NAME, 'override', 'override', Trigger::at($now), $to, SupportOverrideNotice::payload(SupportOverrideNotice::STARTED, $override));
        self::runUntilIdle();
        self::assertCount(2, self::sender()->sent);

        self::runAt(self::DAY_BEFORE, 'app:erase-account-mail');
        self::assertStringContainsString('AGENT', Type\string()->coerce(self::scalar("SELECT payload FROM scheduled_notifications WHERE type = 'sign_in_rules.notice'")));
        self::assertSame(2, self::deliveries());

        self::runAt(self::DUE, 'app:erase-account-mail');
        self::assertSame([0, 0], [self::rowCount('SELECT COUNT(*) FROM scheduled_notifications'), self::deliveries()]);
    }

    #[Test]
    public function aPaymentRemindersRecordsStay(): void
    {
        $this->billingWarnings();
        self::runUntilIdle();
        self::connection()->executeStatement('UPDATE scheduled_notifications SET type = :type', ['type' => PaymentReminder::NAME]);

        self::runAt('2028-03-01 03:58:00');

        self::assertSame(3, self::deliveries(), 'its own deliveries say it has been sent');
    }

    #[Test]
    public function theFirstRunTakesTheBacklogInBatches(): void
    {
        $event = $this->event('2027-03-06');
        foreach ([1, 2, 3] as $_) {
            $this->absence($event);
        }
        $this->billingWarnings();
        self::runUntilIdle();
        self::mockTime(new DateTimeImmutable('2027-08-01 12:00:00'));
        $this->absence($event);
        self::runUntilIdle();

        $eraser = self::service(MemberNoticeEraser::class);
        self::assertSame([3, 3], [$eraser->eraseNames(2), $eraser->eraseDeliveries(2)]);
        self::assertSame(1, self::rowCount("SELECT COUNT(*) FROM scheduled_notifications WHERE payload ->> 'name' IS NOT NULL"), 'the recent one stays');
        self::assertSame([0, 0], [$eraser->eraseNames(2), $eraser->eraseDeliveries(2)]);
    }

    #[Test]
    public function theJobRunsEveryDay(): void
    {
        self::assertContains(
            '58 3 * * * php /app/bin/console app:erase-member-notices --no-interaction',
            Str\split(File\read(__DIR__ . '/../../../config/crontab'), "\n"),
        );
    }

    private function consultation(): Consultation
    {
        $now = new DateTimeImmutable(self::SENT);
        $enquiry = new Enquiry($this->organisation, 'Lucia Client', $this->owner, $now);
        $consultation = new Consultation($enquiry, new DateTimeImmutable('2027-06-01 10:00:00'), 'Europe/London', 60, ConsultationHow::VideoCall, null, $this->owner, $now);
        self::em()->persist($enquiry);
        self::em()->persist($consultation);
        self::em()->flush();

        return $consultation;
    }

    private function consultationNotice(Consultation $consultation, User $leader): void
    {
        self::scheduler()->schedule(
            ConsultationNotice::NAME,
            ConsultationNotice::NAME,
            $consultation->getId()->toRfc4122() . ':cancelled:1',
            Trigger::at(new DateTimeImmutable(self::SENT)),
            Audience::members($this->organisation->getId(), [$leader->getId()]),
            ConsultationNotice::payload($consultation, ConsultationNotice::CANCELLED, $this->owner, $leader),
        );
    }

    private function absence(Event $event): void
    {
        $id = 'absence:' . self::rowCount('SELECT COUNT(*) FROM scheduled_notifications');
        self::scheduler()->schedule(
            ShiftAbsenceNotice::NAME,
            $id,
            $id,
            Trigger::at(new DateTimeImmutable(self::SENT)),
            Audience::membersOfEvent($this->organisation->getId(), $event->getId(), Permission::StaffManage),
            ShiftAbsenceNotice::payload($event, $this->owner, 'Ada Obi', 'Bartender', $event->getStartsAt(), $event->getEndsAt(), true),
            $event,
        );
    }

    private function billingWarnings(): void
    {
        $id = $this->organisation->getId();
        $now = new DateTimeImmutable(self::SENT);
        $to = Audience::membersWithPermission($id, Permission::BillingRead);
        self::scheduler()->schedule(BillingStatusNotice::NAME, BillingStatusNotice::NAME, 'billing-status:1', Trigger::at($now), $to, BillingStatusNotice::payload($id, SubscriptionStatus::ReadOnly, null, null));
        self::scheduler()->schedule(UsageWarningNotice::NAME, UsageWarningNotice::NAME, 'usage-warning:1', Trigger::at($now), $to, UsageWarningNotice::payload($id, UsageKind::AiRequest, 80, 4, 5, new DateTimeImmutable('2027-04-01'), 13));
    }

    private function end(string $outcome, string ...$keys): void
    {
        if ('cancelled' === $outcome) {
            foreach ($keys as $key) {
                self::assertSame(1, self::scheduler()->cancel($key));
            }
        }

        if ('failed' === $outcome) {
            self::sender()->failuresLeft = 100;
        }

        for ($attempt = 1; $attempt <= 6; ++$attempt) {
            self::runUntilIdle();
            self::connection()->executeStatement("UPDATE notification_deliveries SET next_attempt_at = :now WHERE status = 'pending'", ['now' => self::SENT]);
        }

        self::assertSame(0, self::rowCount("SELECT COUNT(*) FROM notification_deliveries WHERE status = 'pending'"));
        self::assertSame('failed' === $outcome, 0 < self::rowCount("SELECT COUNT(*) FROM notification_deliveries WHERE status = 'failed'"));
    }

    private function report(string $kind, string $delivery): void
    {
        self::service(MailWebhook::class)->receive(['RecordType' => $kind, 'Type' => 'HardBounce', 'Email' => $this->ownersAddress(), 'Metadata' => ['delivery' => $delivery]]);
    }

    private function ownersAddress(): string
    {
        return Type\non_empty_string()->coerce(self::scalar('SELECT address FROM email_addresses WHERE user_id = :owner', ['owner' => $this->owner->getId()->toRfc4122()]));
    }

    /** @return array<string, mixed> */
    private static function payload(string $type): array
    {
        return Json\typed(Type\string()->coerce(self::scalar('SELECT payload FROM scheduled_notifications WHERE type = :type', ['type' => $type])), Type\dict(Type\string(), Type\mixed()));
    }

    /** @return list<array<string, mixed>> */
    private static function warningRows(): array
    {
        return self::connection()->fetchAllAssociative('SELECT * FROM scheduled_notifications ORDER BY id');
    }

    private static function deliveries(): int
    {
        return self::rowCount('SELECT COUNT(*) FROM notification_deliveries');
    }

    private static function runAt(string $at, string $command = 'app:erase-member-notices'): string
    {
        self::mockTime(new DateTimeImmutable($at));
        $tester = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find($command));
        self::assertSame(Command::SUCCESS, $tester->execute([]));

        return $tester->getDisplay();
    }
}
