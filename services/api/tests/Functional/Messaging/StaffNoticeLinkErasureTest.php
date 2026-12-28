<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\Exception\Unreachable;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\PushTargets;
use App\Domain\Organisation\Retention\GuestDataRetentions;
use App\Domain\Organisation\Retention\RunEvents;
use App\Domain\Staff\Absence\ShiftAbsenceNotice;
use App\Domain\Staff\Erasure\StaffingEraser;
use App\Domain\Staff\ShiftNotice\ShiftConcludedNotice;
use App\Domain\Staff\ShiftNotice\StaffRemovedNotice;
use App\Domain\Staff\ShiftNotice\ToldShifts;
use App\Domain\Staff\StaffRoster;
use App\Domain\User\TokenIssuer;
use App\Entity\Event;
use App\Entity\GuestDataRetention;
use App\Entity\Organisation;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\Permission;
use App\Enum\PushTargetKind;
use App\Tests\Double\Messaging\RecordingPushSender;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\File;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Uid\Uuid;

final class StaffNoticeLinkErasureTest extends MessagingTestCase
{
    use ClockSensitiveTrait;

    private const string NOW = '2027-03-01 10:00:00';

    private const string SENT = '2027-03-01 10:15:00';

    /** A week before the run, which is 365 days after the event's end on 6 March at 22:00 UTC. */
    private const string NOTICED = '2028-02-27 22:00:00';

    private const string RUN = '2028-03-05 22:00:00';

    private Event $gala;

    private User $bisi;

    private User $chidi;

    protected function setUp(): void
    {
        self::mockTime(new DateTimeImmutable(self::NOW));
        parent::setUp();
        $this->gala = $this->published();
        $this->bisi = $this->pushable('bisi');
        $this->chidi = $this->pushable('chidi');
    }

    #[Test]
    public function theRunErasesEveryLinkToWorkersOnTheRosterAndOffItAndKeepsWhatHappened(): void
    {
        $later = $this->published('2027-03-07');
        foreach ([$this->gala, $later] as $event) {
            $this->noticesOfEveryKind($event);
        }
        self::connection()->executeStatement("UPDATE scheduled_notifications SET payload = payload - 'name' WHERE event_id = :id AND type = :type", ['id' => self::id($this->gala), 'type' => ShiftAbsenceNotice::NAME]);
        $before = self::outcomes($this->gala);
        self::assertSame([true, true], $this->linked($this->gala));

        $this->fixedRun();

        self::assertSame([false, false], $this->linked($this->gala));
        self::assertSame($before, self::outcomes($this->gala), 'each notice, how it ended and when it was sent stay');
        self::assertSame([true, true], $this->linked($later), 'the same workers at an event a day short of its 365');
        self::assertSame(2, self::rowCount('SELECT COUNT(*) FROM users WHERE id IN (:a, :b)', ['a' => $this->bisi->getId()->toRfc4122(), 'b' => $this->chidi->getId()->toRfc4122()]));
    }

    #[Test]
    public function aHostsOwnDeliveriesStayTheirs(): void
    {
        $this->absence($this->gala, $this->bisi);
        $this->pushTo($this->owner);
        self::runUntilIdle();
        $theirs = ['type' => ShiftAbsenceNotice::NAME, 'owner' => $this->owner->getId()->toRfc4122()];
        self::assertSame(1, self::rowCount('SELECT COUNT(*) FROM notification_deliveries WHERE type = :type AND recipient_id = :owner', $theirs));

        $this->erase($this->gala);

        self::assertSame(1, self::rowCount('SELECT COUNT(*) FROM notification_deliveries WHERE type = :type AND recipient_id = :owner', $theirs));
        self::assertSame([false, false], $this->linked($this->gala));
    }

    /** @param callable(self, Event): void $left */
    #[Test]
    #[DataProvider('links')]
    public function aLinkAloneIsEnoughToPutAnEventInTheFixedRunOnly(callable $left): void
    {
        self::assertSame([], $this->due(true));

        $left($this, $this->gala);
        self::connection()->executeStatement('DELETE FROM staff_members WHERE event_id = :id', ['id' => self::id($this->gala)]);

        self::assertSame([self::id($this->gala)], $this->due(true));
        self::assertSame([], $this->due(false), 'a period of the host’s own erases no staffing');
    }

    /** @return iterable<string, array{callable(self, Event): void}> */
    public static function links(): iterable
    {
        yield 'who could not make it' => [static function (self $test, Event $event): void {
            $test->absence($event, $test->bisi);
        }];
        yield 'who was taken off' => [static function (self $test, Event $event): void {
            $test->takenOff($event, $test->bisi);
        }];
        yield 'whose push went' => [static function (self $test, Event $event): void {
            $test->called($event, $test->bisi);
            self::runUntilIdle();
        }];
    }

    #[Test]
    public function anEventErasedBeforeRolloutIsCleanedOnceAndNoOtherIs(): void
    {
        $notErased = $this->published();
        foreach ([$this->gala, $notErased] as $event) {
            $this->noticesOfEveryKind($event);
        }
        $this->erasedBeforeRollout($this->gala);
        self::assertSame([true, true], $this->linked($this->gala));

        self::assertStringContainsString('of 1 events', self::sweep());
        self::assertSame([false, false], $this->linked($this->gala));
        self::assertSame([true, true], $this->linked($notErased));

        $cleaned = self::stored($this->gala);
        self::assertStringContainsString('of 0 events', self::sweep());
        self::assertSame($cleaned, self::stored($this->gala));
    }

    #[Test]
    public function aRestoreFromBeforeTheErasureLosesTheLinksAgain(): void
    {
        $this->noticesOfEveryKind($this->gala);
        $tables = ['scheduled_notifications', 'notification_deliveries'];
        foreach ($tables as $table) {
            self::connection()->executeStatement(Str\format('CREATE TEMP TABLE backup_%1$s ON COMMIT DROP AS SELECT * FROM %1$s', $table));
        }
        $this->erase($this->gala);
        self::connection()->executeStatement('DELETE FROM scheduled_notifications');
        foreach ($tables as $table) {
            self::connection()->executeStatement(Str\format('INSERT INTO %1$s SELECT * FROM backup_%1$s', $table));
        }
        self::connection()->executeStatement('UPDATE events SET staffing_erased_at = NULL');
        self::assertSame([true, true], $this->linked($this->gala));

        self::service(StaffingEraser::class)->replayKept();

        self::assertSame([false, false], $this->linked($this->gala));
    }

    #[Test]
    public function aNoticeStillToGoNeverGoesOnceErased(): void
    {
        $this->called($this->gala, $this->chidi);
        $this->takenOff($this->gala, $this->bisi);

        $this->erase($this->gala);
        self::mockTime(new DateTimeImmutable(self::SENT));
        self::runUntilIdle();

        self::assertSame([], self::service(RecordingPushSender::class)->sent);
        self::assertSame([false, false], $this->linked($this->gala));
        self::assertSame(0, self::rowCount("SELECT COUNT(*) FROM scheduled_notifications WHERE status = 'pending'"));
    }

    /** The erasure can commit after the worker has read whom a notice is for and before it writes them down. */
    #[Test]
    public function aWorkerHoldingTheOldAudienceWritesNobodyBack(): void
    {
        $this->takenOff($this->gala, $this->bisi);
        self::connection()->executeStatement('UPDATE events SET staffing_erased_at = :now', ['now' => self::NOW]);

        self::mockTime(new DateTimeImmutable(self::SENT));
        self::runUntilIdle();

        self::assertSame(0, self::rowCount('SELECT COUNT(*) FROM notification_deliveries'));
        self::assertSame('cancelled', self::scalar('SELECT status FROM scheduled_notifications WHERE type = :type', ['type' => StaffRemovedNotice::NAME]));
    }

    #[Test]
    public function aPushThatFailsAfterTheErasureIsNotTextedOrWrittenAgain(): void
    {
        $this->takenOff($this->gala, $this->bisi, '+2348031110010');
        self::mockTime(new DateTimeImmutable(self::SENT));
        self::worker()->step();
        self::assertSame(1, self::rowCount('SELECT COUNT(*) FROM notification_deliveries'));
        self::connection()->executeStatement('UPDATE events SET staffing_erased_at = :now', ['now' => self::NOW]);
        self::connection()->executeStatement('DELETE FROM push_targets');
        self::service(RecordingPushSender::class)->refusing = static fn (): Unreachable => new Unreachable('No device takes push.');

        self::runUntilIdle();

        self::assertSame(['push'], self::connection()->fetchFirstColumn('SELECT channel FROM notification_deliveries'));
    }

    #[Test]
    public function theJobRunsEveryDay(): void
    {
        self::assertContains('51 3 * * * php /app/bin/console app:erase-staff-notice-links --no-interaction', Str\split(File\read(__DIR__ . '/../../../config/crontab'), "\n"));
    }

    private function noticesOfEveryKind(Event $event): void
    {
        $this->absence($event, $this->bisi);
        $this->absence($event, $this->chidi);
        $this->takenOff($event, $this->bisi);
        $this->called($event, $this->chidi);
        self::mockTime(new DateTimeImmutable(self::SENT));
        self::runUntilIdle();
        self::mockTime(new DateTimeImmutable(self::NOW));
        self::assertSame(2, self::rowCount("SELECT COUNT(*) FROM notification_deliveries WHERE event_id = :id AND recipient_kind = 'staff' AND channel = 'push' AND status = 'sent' AND recipient_id IN (:bisi, :chidi)", ['id' => self::id($event), 'bisi' => $this->bisi->getId()->toRfc4122(), 'chidi' => $this->chidi->getId()->toRfc4122()]));
    }

    private function absence(Event $event, User $by): void
    {
        $id = Uuid::v7()->toRfc4122();
        self::scheduler()->schedule(
            ShiftAbsenceNotice::NAME,
            ShiftAbsenceNotice::NAME . ':' . $id,
            'shift-absence:' . $id,
            Trigger::at(new DateTimeImmutable(self::NOW)),
            Audience::membersOfEvent($this->organisation->getId(), $event->getId(), Permission::StaffManage, [$by->getId()]),
            ShiftAbsenceNotice::payload($event, $by, $by->getName(), 'Bartender', $event->getStartsAt(), $event->getEndsAt(), true),
            $event,
        );
    }

    private function takenOff(Event $event, User $worker, ?string $mobile = null): void
    {
        self::service(StaffRoster::class)->remove($this->rostered($event, $worker, $mobile), $this->owner);
    }

    private function called(Event $event, User $worker): void
    {
        $entry = $this->rostered($event, $worker, null);
        self::scheduler()->schedule(
            ShiftConcludedNotice::NAME,
            ShiftConcludedNotice::key($entry),
            $entry->getId()->toRfc4122(),
            Trigger::at(new DateTimeImmutable(self::NOW)),
            Audience::staffMember($event->getId(), $entry->getId()),
            ['staffMemberId' => $entry->getId()->toRfc4122(), 'kind' => ShiftConcludedNotice::CALLED_OFF, 'day' => '2027-03-06', 'startsAt' => []],
            $event,
        );
    }

    private function rostered(Event $event, User $worker, ?string $mobile): StaffMember
    {
        $entry = new StaffMember($event, $worker->getName(), $mobile, null, null);
        $entry->linkAccount($worker);
        self::em()->persist($entry);
        self::em()->flush();
        self::service(ToldShifts::class)->toldNow($entry);
        self::em()->flush();

        return $entry;
    }

    private function pushable(string $name): User
    {
        $user = $this->account($name);
        $this->pushTo($user);

        return $user;
    }

    private function pushTo(User $user): void
    {
        $session = self::service(TokenIssuer::class)->issueFor($user)->sessionId;
        self::em()->flush();
        self::connection()->executeStatement("UPDATE refresh_tokens SET expires_at = '2029-01-01' WHERE chain_id = :chain", ['chain' => $session->toRfc4122()]);
        self::service(PushTargets::class)->register($user->getId(), $session, PushTargetKind::Expo, 'ExponentPushToken[' . $user->getId()->toRfc4122() . ']');
    }

    private function published(string $on = '2027-03-06'): Event
    {
        $event = $this->event($on);
        $event->makeLive(new DateTimeImmutable(self::NOW));
        self::em()->flush();

        return $event;
    }

    private function fixedRun(): void
    {
        self::em()->persist(new GuestDataRetention(self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone'), true));
        self::em()->flush();

        foreach ([self::NOTICED, self::RUN] as $at) {
            self::mockTime(new DateTimeImmutable($at));
            self::service(GuestDataRetentions::class)->runDue();
        }
    }

    private function erase(Event $event): void
    {
        self::em()->wrapInTransaction(fn () => self::service(StaffingEraser::class)->erase($this->organisation, [self::id($event)], [], [], new DateTimeImmutable(self::NOW)));
    }

    /** As the erasure left an event before this story: its roster and the absences' names gone, and every link kept. */
    private function erasedBeforeRollout(Event $event): void
    {
        $id = ['id' => self::id($event)];
        self::connection()->executeStatement('DELETE FROM staff_members WHERE event_id = :id', $id);
        self::connection()->executeStatement("UPDATE scheduled_notifications SET payload = payload - 'name' WHERE event_id = :id", $id);
        self::connection()->executeStatement("UPDATE events SET staffing_erased_at = '2027-03-01 09:00:00' WHERE id = :id", $id);
    }

    /** @return list<string> */
    private function due(bool $fixed): array
    {
        $events = self::service(RunEvents::class)->of($this->organisation, GuestDataRetention::FIXED_DAYS, new DateTimeImmutable(self::RUN), $fixed);

        return Vec\map(Vec\filter($events, static fn ($event): bool => $event->staffing), static fn ($event): string => $event->id);
    }

    /** @return array{bool, bool} whether any column of any stored row about the event holds each worker's account */
    private function linked(Event $event): array
    {
        $stored = self::stored($event);

        return [Str\contains($stored, $this->bisi->getId()->toRfc4122()), Str\contains($stored, $this->chidi->getId()->toRfc4122())];
    }

    private static function stored(Event $event): string
    {
        return Type\string()->coerce(self::scalar(
            <<<'SQL'
                SELECT COALESCE((SELECT string_agg(to_jsonb(s)::text, ' ' ORDER BY s.id) FROM scheduled_notifications s WHERE s.event_id = :event), '')
                    || COALESCE((SELECT string_agg(to_jsonb(d)::text, ' ' ORDER BY d.id) FROM notification_deliveries d WHERE d.event_id = :event), '')
                SQL,
            ['event' => self::id($event)],
        ));
    }

    /** @return list<array<string, mixed>> */
    private static function outcomes(Event $event): array
    {
        return self::connection()->fetchAllAssociative(
            'SELECT s.type, s.status, s.finished_at, d.channel, d.status AS sent, d.attempts, d.finished_at AS sent_at FROM scheduled_notifications s LEFT JOIN notification_deliveries d ON d.scheduled_notification_id = s.id WHERE s.event_id = :event ORDER BY s.id, d.id',
            ['event' => self::id($event)],
        );
    }

    private static function sweep(): string
    {
        $tester = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find('app:erase-staff-notice-links'));
        self::assertSame(Command::SUCCESS, $tester->execute([]));

        return $tester->getDisplay();
    }

    private static function id(Event $event): string
    {
        return $event->getId()->toRfc4122();
    }
}
