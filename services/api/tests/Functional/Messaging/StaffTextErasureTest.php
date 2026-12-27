<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Deletion\DeletionReplay;
use App\Deletion\Pruner;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\NotificationRegistry;
use App\Domain\Messaging\Webhook\SmsStatusWebhook;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\RunOfShow\Cue\Texts\CueCorrectionNotice;
use App\Domain\RunOfShow\Cue\Texts\CueTextNotice;
use App\Domain\Staff\Link\Text\StaffLinkTextNotice;
use App\Domain\Staff\Link\Text\StaffTextQueue;
use App\Domain\Staff\ShiftNotice\ShiftConcludedNotice;
use App\Domain\Staff\ShiftNotice\StaffRemovedNotice;
use App\Domain\Staff\ShiftNotice\ToldShifts;
use App\Domain\Staff\StaffContactsEraser;
use App\Domain\Staff\StaffRoster;
use App\Domain\Staff\StaffTextEraser;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Entity\Event;
use App\Entity\StaffMember;
use App\Enum\GuestChannel;
use App\Enum\GuestSuppressionReason;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\Plan;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\File;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Uid\Uuid;

final class StaffTextErasureTest extends MessagingTestCase
{
    use ClockSensitiveTrait;

    private const string NOW = '2027-03-01 10:00:00';

    /** The event ends 6 March at 22:00 UTC. */
    private const string DAY_BEFORE = '2027-04-04 22:00:00';

    private const string DUE = '2027-04-05 22:00:00';

    private const string BISI = '+2348031110010';

    private const string CHIDI = '+2348031110011';

    private Event $gala;

    protected function setUp(): void
    {
        self::mockTime(new DateTimeImmutable(self::NOW));
        parent::setUp();
        $this->gala = $this->published();
        self::connection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = 100000 WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        );
    }

    #[Test]
    public function aRemovalTakesTheNumberOutOfEveryStoredTextAndLeavesOtherWorkersAndOtherEvents(): void
    {
        $bisi = $this->rostered($this->gala, 'Bisi Ola', self::BISI);
        $chidi = $this->rostered($this->gala, 'Chidi Eze', self::CHIDI);
        $elsewhere = $this->rostered($this->published(), 'Bisi Ola', self::BISI);
        $kept = 0;

        foreach ([$bisi, $chidi, $elsewhere] as $entry) {
            $kept = $this->copiesOfEveryKind($entry);
        }

        $this->remove($bisi);

        self::assertSame([0, 0], self::held($bisi));
        self::assertSame([$kept, 3], self::held($chidi));
        self::assertSame([$kept, 3], self::held($elsewhere));
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala));
    }

    #[Test]
    public function aTextNotYetSentNeverGoesOnceTheirNumberIsErased(): void
    {
        $bisi = $this->rostered($this->gala, 'Bisi Ola', self::BISI);
        $chidi = $this->rostered($this->gala, 'Chidi Eze', self::CHIDI);
        $this->link($bisi);
        $this->link($chidi);
        $this->remove($bisi);
        self::runUntilIdle();

        self::assertSame([self::CHIDI], self::textedNumbers());
    }

    #[Test]
    public function anAttemptUnderWayAtTheRemovalIsNeitherRetriedNorKeepsTheNumber(): void
    {
        $bisi = $this->rostered($this->gala, 'Bisi Ola', self::BISI);
        $this->link($bisi);
        self::connection()->executeStatement("UPDATE notification_deliveries SET claimed_at = :now, claimed_until = :lease, attempts = 1 WHERE status = 'pending'", ['now' => self::NOW, 'lease' => '2027-03-01 10:01:00']);

        $this->remove($bisi);
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala));

        self::mockTime(new DateTimeImmutable('2027-03-01 10:05:00'));
        self::runUntilIdle();

        self::assertSame([], self::textedNumbers());
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala));
    }

    #[Test]
    public function theRemovalTextStillGoesAndItsOwnRecordsLoseTheNumberAsItDoes(): void
    {
        $bisi = $this->briefed($this->gala, 'Bisi Ola', self::BISI);
        $this->remove($bisi);
        self::assertStringNotContainsString('Bisi Ola', self::storedFor($this->gala), 'no name is kept for it');

        self::mockTime(new DateTimeImmutable('2027-03-01 10:15:00'));
        self::runUntilIdle();

        self::assertSame([self::BISI], self::textedNumbers());
        self::assertSame(NotificationDeliveryStatus::Sent->value, self::scalar('SELECT status FROM notification_deliveries WHERE type = :type', ['type' => StaffRemovedNotice::NAME]));
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala));
    }

    #[Test]
    public function aRemovalTextHeldOvernightKeepsTheNumberUntilItGoesInTheMorning(): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-01 21:00:00'));
        $this->remove($this->briefed($this->gala, 'Bisi Ola', self::BISI));
        self::mockTime(new DateTimeImmutable('2027-03-01 21:15:00'));
        self::runUntilIdle();
        self::runAt('2027-03-02 07:59:00');
        self::runUntilIdle();
        self::assertSame([], self::textedNumbers());
        self::assertStringContainsString(self::BISI, self::storedFor($this->gala));

        self::mockTime(new DateTimeImmutable('2027-03-02 08:00:00'));
        self::runUntilIdle();
        self::assertSame([self::BISI], self::textedNumbers());
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala));
    }

    #[Test]
    public function aRemovalTextThatFailsForGoodLosesTheNumber(): void
    {
        $this->remove($this->briefed($this->gala, 'Bisi Ola', self::BISI));
        self::connection()->executeStatement('UPDATE billing_accounts SET credit_balance = 0');
        self::mockTime(new DateTimeImmutable('2027-03-01 10:15:00'));
        self::runUntilIdle();

        self::assertSame('failed', self::scalar('SELECT status FROM notification_deliveries'));
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala));
    }

    #[Test]
    public function aLateReportOnTheRemovalTextBringsNothingBack(): void
    {
        $this->remove($this->briefed($this->gala, 'Bisi Ola', self::BISI));
        self::mockTime(new DateTimeImmutable('2027-03-01 10:15:00'));
        self::runUntilIdle();
        $ended = self::scalar('SELECT finished_at FROM notification_deliveries');

        self::mockTime(new DateTimeImmutable('2027-03-02 10:15:00'));
        self::service(SmsStatusWebhook::class)->receive('SM' . Str\pad_left('1', 32, '0'), 'undelivered', '30003');

        self::assertSame(['bounced', $ended], [self::scalar('SELECT provider_report FROM notification_deliveries'), self::scalar('SELECT finished_at FROM notification_deliveries')]);
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala));
    }

    #[Test]
    public function aRemovedWorkerWhoStoppedTextsLeavesNoNumberInTheNoticeNobodyReceives(): void
    {
        $bisi = $this->briefed($this->gala, 'Bisi Ola', self::BISI);
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Texts, self::BISI, GuestSuppressionReason::OptedOut);

        $this->remove($bisi);
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala), 'gone at once');

        self::mockTime(new DateTimeImmutable('2027-03-01 10:15:00'));
        self::runUntilIdle();
        self::assertSame([[], 0], [self::textedNumbers(), self::rowCount('SELECT COUNT(*) FROM notification_deliveries')]);
        self::assertSame(1, self::rowCount('SELECT COUNT(*) FROM scheduled_notifications WHERE type = :type', ['type' => StaffRemovedNotice::NAME]), 'what happened stays');
    }

    #[Test]
    public function aRemovalTextNobodyCouldReceiveByTheTimeItWasDueLosesTheNumberThen(): void
    {
        $this->remove($this->briefed($this->gala, 'Bisi Ola', self::BISI));
        self::assertStringContainsString(self::BISI, self::storedFor($this->gala), 'the text still owed keeps it');
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Texts, self::BISI, GuestSuppressionReason::OptedOut);

        self::mockTime(new DateTimeImmutable('2027-03-01 10:15:00'));
        self::runUntilIdle();

        self::assertSame([], self::textedNumbers());
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala));
    }

    #[Test]
    public function aRemovalTextNeverFannedOutLosesTheNumberWithARunToSpareBeforeFortyEightHoursAndNeverGoes(): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-01 10:01:00'));
        $this->remove($this->briefed($this->gala, 'Bisi Ola', self::BISI));

        self::runAt('2027-03-03 09:45:00');
        self::assertStringContainsString(self::BISI, self::storedFor($this->gala));

        self::runAt('2027-03-03 09:50:00');
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala), 'the 09:55 and 10:00 runs could both be missed');

        self::runUntilIdle();
        self::assertSame([], self::textedNumbers());
    }

    #[Test]
    public function aRemovalTextFannedOutAndStillPendingAtTheLimitLosesTheNumberAndIsCancelled(): void
    {
        $this->removalHeldUntilItsLimit();

        self::runAt('2027-03-03 07:45:00');
        self::assertSame(self::BISI, self::scalar('SELECT address FROM notification_deliveries'));

        self::runAt('2027-03-03 07:50:00');
        self::assertSame([null, 'pending'], [self::scalar('SELECT address FROM notification_deliveries'), self::scalar('SELECT status FROM notification_deliveries')]);
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala));

        self::mockTime(new DateTimeImmutable('2027-03-03 08:00:00'));
        self::runUntilIdle();
        self::assertSame([], self::textedNumbers());
        self::assertNotContains(self::scalar('SELECT status FROM notification_deliveries'), ['pending', 'sent']);
    }

    #[Test]
    public function aRemovalTextPastItsLimitNeverGoesEvenWhenNoSweepRan(): void
    {
        $this->removalHeldUntilItsLimit();

        self::mockTime(new DateTimeImmutable('2027-03-03 08:00:00'));
        self::runUntilIdle();

        self::assertSame([], self::textedNumbers());
        self::assertSame(NotificationDeliveryStatus::TooLate->value, self::scalar('SELECT status FROM notification_deliveries'));
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala));
    }

    #[Test]
    public function aRemovalTextQueuedBeforeRolloutNeverGoesPastTheLimitWhenTheWorkerRunsBeforeTheFirstSweep(): void
    {
        $this->removalQueuedBeforeRollout();

        self::mockTime(new DateTimeImmutable('2027-03-03 10:00:00'));
        self::runUntilIdle();

        self::assertSame([[], 0], [self::textedNumbers(), self::rowCount('SELECT COUNT(*) FROM notification_deliveries')]);
        self::assertSame('too_late', self::scalar('SELECT status FROM scheduled_notifications'));
        self::assertErasedForGood($this->gala);
    }

    #[Test]
    public function aRemovalTextFannedOutBeforeRolloutNeverGoesPastTheLimitWhenTheWorkerRunsBeforeTheFirstSweep(): void
    {
        $this->removalHeldUntilItsLimit();
        $this->asStoredBeforeRollout();

        self::mockTime(new DateTimeImmutable('2027-03-03 08:01:00'));
        self::runUntilIdle();

        self::assertSame([], self::textedNumbers());
        self::assertSame([NotificationDeliveryStatus::TooLate->value, 0], [self::scalar('SELECT status FROM notification_deliveries'), self::scalar('SELECT attempts FROM notification_deliveries')]);
        self::assertErasedForGood($this->gala);
    }

    #[Test]
    public function aRemovalTextQueuedBeforeRolloutStillGoesWithinTheLimit(): void
    {
        $this->removalQueuedBeforeRollout();

        self::mockTime(new DateTimeImmutable('2027-03-03 09:44:00'));
        self::runUntilIdle();

        self::assertSame([self::BISI], self::textedNumbers());
        self::assertSame(NotificationDeliveryStatus::Sent->value, self::scalar('SELECT status FROM notification_deliveries'));
        self::assertErasedForGood($this->gala);
    }

    #[Test]
    public function aRemovalTextCancelledBecauseSoirelyStoppedTheOrganisationLosesTheNumber(): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-01 21:00:00'));
        $this->remove($this->briefed($this->gala, 'Bisi Ola', self::BISI));
        self::mockTime(new DateTimeImmutable('2027-03-01 21:15:00'));
        self::runUntilIdle();
        self::assertSame(self::BISI, self::scalar('SELECT address FROM notification_deliveries'));
        self::connection()->executeStatement('UPDATE organisations SET messages_stopped_at = :at WHERE id = :id', ['at' => '2027-03-01 22:00:00', 'id' => $this->organisation->getId()->toRfc4122()]);

        self::mockTime(new DateTimeImmutable('2027-03-02 08:00:00'));
        self::runUntilIdle();

        self::assertSame([], self::textedNumbers());
        self::assertSame(['cancelled', 'messages_stopped'], [self::scalar('SELECT status FROM notification_deliveries'), self::scalar('SELECT not_sent_reason FROM notification_deliveries')]);
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala));
    }

    #[Test]
    public function everyTextToStaffIsOneTheEraserClears(): void
    {
        $texts = Vec\map(
            Vec\filter(
                self::service(NotificationRegistry::class)->types(),
                static fn (NotificationTypeInterface $type): bool => Iter\contains([NotificationAudienceKind::Staff, NotificationAudienceKind::Person], $type->audienceKind()) && Iter\contains($type->channels(), NotificationChannel::Sms),
            ),
            static fn (NotificationTypeInterface $type): string => $type->name(),
        );
        $clearedByCueTextRun = [CueTextNotice::NAME, CueCorrectionNotice::NAME];

        self::assertEqualsCanonicalizing([...StaffTextEraser::TYPES, StaffRemovedNotice::NAME, ...$clearedByCueTextRun], $texts);
    }

    /** @return iterable<string, array{Plan}> */
    public static function plans(): iterable
    {
        yield 'Free' => [Plan::Free];
        yield 'Enterprise' => [Plan::Enterprise];
    }

    #[Test]
    #[DataProvider('plans')]
    public function thirtyDaysAfterTheEventAWorkerStillOnTheRosterLosesTheNumberThereToo(Plan $plan): void
    {
        self::service(PlanChanger::class)->change($this->organisation, $plan, 'Ada at Soirely', 'A test needs it.');
        self::em()->flush();
        $bisi = $this->rostered($this->gala, 'Bisi Ola', self::BISI);
        $kept = $this->copiesOfEveryKind($bisi);

        self::runAt(self::DAY_BEFORE);
        self::assertSame([$kept, 3], self::held($bisi), 'within its retention period');

        self::assertStringContainsString(Str\format('from %d stored texts', $kept + 3), self::runAt(self::DUE));
        self::assertSame([0, 0], self::held($bisi));
        self::assertStringContainsString('from 0 stored texts', self::runAt(self::DUE), 'a second run finds nothing');
        self::assertSame(self::BISI, self::em()->find(StaffMember::class, $bisi->getId())?->getMobile(), 'the staff list goes by its own nightly run');
    }

    #[Test]
    public function theStaffListsOwnPurgeTakesTheStoredTextsWithIt(): void
    {
        $bisi = $this->rostered($this->gala, 'Bisi Ola', self::BISI);
        $this->copiesOfEveryKind($bisi);

        self::mockTime(new DateTimeImmutable(self::DUE));
        self::service(StaffContactsEraser::class)->eraseDue();

        self::assertSame([0, 0], self::held($bisi));
    }

    #[Test]
    public function aTextStillWaitingWhenTheNumberIsDueToGoIsCancelled(): void
    {
        $bisi = $this->rostered($this->gala, 'Bisi Ola', self::BISI);
        $this->copy(ShiftConcludedNotice::NAME, $bisi, 'pending', ['staffMemberId' => $bisi->getId()->toRfc4122(), 'kind' => ShiftConcludedNotice::ENDED, 'day' => '2027-03-06', 'startsAt' => []]);
        self::connection()->executeStatement('UPDATE events SET ended_at = ends_at_utc');

        self::runAt(self::DUE);
        self::runUntilIdle();

        self::assertSame([], self::textedNumbers());
        self::assertSame('cancelled', self::scalar('SELECT status FROM notification_deliveries'));
    }

    #[Test]
    public function anEventNeverPublishedKeepsThemUntilItIsPermanentlyDeleted(): void
    {
        $draft = $this->event('2027-03-06');
        $bisi = $this->rostered($draft, 'Bisi Ola', self::BISI);
        $kept = $this->copiesOfEveryKind($bisi);

        self::runAt('2027-12-01 10:00:00');
        self::assertSame([$kept, 3], self::held($bisi));

        $draft->setDeletedAt(new DateTimeImmutable('2027-12-01 10:00:00'));
        self::em()->flush();
        self::mockTime(new DateTimeImmutable('2028-01-01 10:00:00'));
        self::em()->clear();
        self::service(Pruner::class)->prune();

        self::assertSame([0, 0], self::held($bisi));
    }

    #[Test]
    public function theFirstRunClearsWhatWasStoredBeforeItInBatches(): void
    {
        $gone = Uuid::v7();
        self::connection()->executeStatement("UPDATE events SET status = 'draft'");

        for ($n = 0; $n < 3; ++$n) {
            $this->removalBeforeRollout($gone, 'fanned_out', 'sent');
        }
        $this->removalBeforeRollout($gone, 'fanned_out', null);
        $this->removalBeforeRollout($gone, 'pending', null);

        self::assertSame(7, self::service(StaffTextEraser::class)->eraseDue(2), 'three deliveries and the four rows whose send is over');
        self::assertSame(1, self::rowCount("SELECT COUNT(*) FROM scheduled_notifications WHERE audience::text LIKE '%Bisi Ola%'"), 'the one still owed');
        self::assertSame(0, self::service(StaffTextEraser::class)->eraseDue(2));
    }

    #[Test]
    public function aBackupTakenBeforeTheRemovalHasThemOffTheRosterAgainAndTellsNobody(): void
    {
        $bisi = $this->briefed($this->gala, 'Bisi Ola', self::BISI);
        $this->link($bisi);
        $id = $bisi->getId()->toRfc4122();
        $backup = Dict\from_keys(
            ['staff_members', 'staff_link_texts', 'scheduled_notifications', 'notification_deliveries'],
            static fn (string $table): array => self::connection()->fetchFirstColumn(Str\format('SELECT to_jsonb(t) FROM %s t', $table)),
        );
        $this->remove($bisi);

        foreach (['notification_deliveries', 'scheduled_notifications'] as $table) {
            self::connection()->executeStatement(Str\format('DELETE FROM %s', $table));
        }
        foreach ($backup as $table => $rows) {
            foreach ($rows as $row) {
                self::connection()->executeStatement(Str\format('INSERT INTO %1$s SELECT * FROM jsonb_populate_record(NULL::%1$s, CAST(:row AS jsonb))', $table), ['row' => $row]);
            }
        }
        self::em()->clear();
        self::assertStringContainsString(self::BISI, self::storedFor($this->gala));

        self::service(DeletionReplay::class)->run();

        self::assertSame(0, self::rowCount('SELECT COUNT(*) FROM staff_members WHERE id = :id', ['id' => $id]));
        self::assertStringNotContainsString(self::BISI, self::storedFor($this->gala));
        self::mockTime(new DateTimeImmutable('2027-03-01 10:15:00'));
        self::runUntilIdle();
        self::assertSame([], self::textedNumbers());
        self::assertSame(0, self::service(DeletionReplay::class)->run(), 'a second replay finds nothing to change');
    }

    #[Test]
    public function theFirstTextAfterTheHistoryIsErasedCarriesItsOptOutLineAgain(): void
    {
        $this->link($this->rostered($this->gala, 'Bisi Ola', self::BISI));
        self::runUntilIdle();
        self::connection()->executeStatement('UPDATE notification_deliveries SET address = NULL');
        $this->link($this->rostered($this->published(), 'Bisi Ola', self::BISI));
        self::runUntilIdle();

        $bodies = Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): string => $one['body']);
        self::assertCount(2, $bodies);
        foreach ($bodies as $body) {
            self::assertStringContainsStringIgnoringCase('stop', $body);
        }
    }

    #[Test]
    public function theJobRunsEveryFiveMinutes(): void
    {
        self::assertContains('*/5 * * * * php /app/bin/console app:erase-staff-texts --no-interaction', Str\split(File\read(__DIR__ . '/../../../config/crontab'), "\n"));
    }

    private function published(): Event
    {
        $event = $this->event('2027-03-06');
        $event->makeLive(new DateTimeImmutable(self::NOW));
        self::em()->flush();

        return $event;
    }

    private function rostered(Event $event, string $name, string $mobile): StaffMember
    {
        $entry = new StaffMember($event, $name, $mobile, null, null);
        self::em()->persist($entry);
        self::em()->flush();

        return $entry;
    }

    private function briefed(Event $event, string $name, string $mobile): StaffMember
    {
        $entry = $this->rostered($event, $name, $mobile);
        self::service(ToldShifts::class)->toldNow($entry);
        self::em()->flush();

        return $entry;
    }

    /** Removed at 08:01, its worker down until the second night, so quiet hours hold it to 08:00 on the third morning: a minute inside 48 hours. */
    private function removalHeldUntilItsLimit(): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-01 08:01:00'));
        $this->remove($this->briefed($this->gala, 'Bisi Ola', self::BISI));
        self::mockTime(new DateTimeImmutable('2027-03-02 21:30:00'));
        self::runUntilIdle();
        self::assertSame('pending', self::scalar('SELECT status FROM notification_deliveries'));
    }

    private function removalQueuedBeforeRollout(): void
    {
        $this->remove($this->briefed($this->gala, 'Bisi Ola', self::BISI));
        $this->asStoredBeforeRollout();
    }

    private function asStoredBeforeRollout(): void
    {
        self::connection()->executeStatement("UPDATE scheduled_notifications SET send_by = NULL, audience = jsonb_set(audience, '{conditions,name}', '\"Bisi Ola\"')");
        self::connection()->executeStatement('UPDATE notification_deliveries SET send_by = NULL');
        self::assertStringContainsString(self::BISI, self::storedFor($this->gala));
    }

    private function link(StaffMember $entry): void
    {
        self::service(StaffTextQueue::class)->queue($entry, $this->owner, true);
        self::em()->flush();
    }

    private function remove(StaffMember $entry): void
    {
        self::service(StaffRoster::class)->remove($entry, $this->owner);
        self::em()->clear();
    }

    /** @return int how many deliveries: each type sent, failed and unsent, a link text's audience holding the number too as it did before sc-207430 */
    private function copiesOfEveryKind(StaffMember $entry): int
    {
        $copies = 0;

        foreach (StaffTextEraser::TYPES as $type) {
            foreach (['sent', 'failed', 'pending'] as $status) {
                $this->copy($type, $entry, $status, ['staffMemberId' => $entry->getId()->toRfc4122()]);
                ++$copies;
            }
        }

        return $copies;
    }

    /** @param array<string, mixed> $payload */
    private function copy(string $type, StaffMember $entry, string $status, array $payload): void
    {
        $event = $entry->getEvent();
        $audience = StaffLinkTextNotice::NAME === $type
            ? Audience::person($entry->getId(), $entry->getMobile() ?? '', 'en')
            : Audience::staffMember($event->getId(), $entry->getId());
        $this->store($type, $event, $audience, $entry->getId(), $entry->getMobile(), 'fanned_out', $status, $payload);
    }

    private function removalBeforeRollout(Uuid $entry, string $scheduled, ?string $delivery): void
    {
        $audience = Audience::removedStaffMember($this->gala->getId(), null, $entry, self::BISI)->toArray();
        $id = $this->store(StaffRemovedNotice::NAME, $this->gala, Audience::removedStaffMember($this->gala->getId(), null, $entry, self::BISI), $entry, self::BISI, $scheduled, $delivery, []);
        $conditions = Type\dict(Type\string(), Type\mixed())->coerce($audience['conditions']);
        self::connection()->executeStatement('UPDATE scheduled_notifications SET audience = :audience WHERE id = :id', ['audience' => Json\encode([...$audience, 'conditions' => [...$conditions, 'name' => 'Bisi Ola']]), 'id' => $id]);
    }

    /** @param array<string, mixed> $payload */
    private function store(string $type, Event $event, Audience $audience, Uuid $recipient, ?string $address, string $scheduled, ?string $delivery, array $payload): string
    {
        $id = Uuid::v7()->toRfc4122();
        $now = new DateTimeImmutable(self::NOW);
        $common = ['event_id' => $event->getId()->toRfc4122(), 'type' => $type, 'source_id' => $id, 'priority' => 2, 'due_at' => $now, 'created_at' => $now];
        $times = ['due_at' => Types::DATETIME_IMMUTABLE, 'created_at' => Types::DATETIME_IMMUTABLE, 'finished_at' => Types::DATETIME_IMMUTABLE, 'next_attempt_at' => Types::DATETIME_IMMUTABLE];
        self::connection()->insert('scheduled_notifications', [
            ...$common,
            'id' => $id,
            'cancellation_key' => 'test:' . $id,
            'organisation_id' => $this->organisation->getId()->toRfc4122(),
            'trigger' => '{}',
            'audience' => Json\encode($audience->toArray()),
            'payload' => Json\encode($payload),
            'status' => $scheduled,
            'finished_at' => 'pending' === $scheduled ? null : $now,
        ], $times);

        if (null !== $delivery) {
            self::connection()->insert('notification_deliveries', [
                ...$common,
                'id' => Uuid::v7()->toRfc4122(),
                'scheduled_notification_id' => $id,
                'recipient_kind' => $audience->kind->value,
                'recipient_id' => $recipient->toRfc4122(),
                'channel' => 'sms',
                'status' => $delivery,
                'address' => $address,
                'next_attempt_at' => $now,
                'finished_at' => 'pending' === $delivery ? null : $now,
            ], $times);
        }

        return $id;
    }

    /** @return array{int, int} how many of their deliveries, and of the audiences sent to them, hold a number */
    private static function held(StaffMember $entry): array
    {
        $id = $entry->getId()->toRfc4122();

        return [
            self::rowCount('SELECT COUNT(*) FROM notification_deliveries WHERE recipient_id = :id AND address IS NOT NULL', ['id' => $id]),
            self::rowCount("SELECT COUNT(*) FROM scheduled_notifications WHERE audience -> 'only' ->> 0 = :id AND audience -> 'conditions' ->> 'address' <> ''", ['id' => $id]),
        ];
    }

    private static function assertErasedForGood(Event $event): void
    {
        $texted = self::textedNumbers();
        self::assertStringNotContainsString(self::BISI, self::storedFor($event));
        self::assertStringNotContainsString('Bisi Ola', self::storedFor($event));

        self::assertStringContainsString('from 0 stored texts', self::runAt('2027-03-03 10:05:00'));
        self::runUntilIdle();
        self::assertSame($texted, self::textedNumbers());
        self::assertStringNotContainsString(self::BISI, self::storedFor($event));
    }

    /** Every column of every stored copy of the event's texts, as one string. */
    private static function storedFor(Event $event): string
    {
        return Type\string()->coerce(self::scalar(
            <<<'SQL'
                SELECT COALESCE((SELECT string_agg(to_jsonb(s)::text, ' ') FROM scheduled_notifications s WHERE s.event_id = :event), '')
                    || COALESCE((SELECT string_agg(to_jsonb(d)::text, ' ') FROM notification_deliveries d WHERE d.event_id = :event), '')
                SQL,
            ['event' => $event->getId()->toRfc4122()],
        ));
    }

    /** @return list<string> */
    private static function textedNumbers(): array
    {
        return Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): string => $one['to']);
    }

    private static function runAt(string $at): string
    {
        self::mockTime(new DateTimeImmutable($at));
        $tester = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find('app:erase-staff-texts'));
        self::assertSame(Command::SUCCESS, $tester->execute([]));

        return $tester->getDisplay();
    }
}
