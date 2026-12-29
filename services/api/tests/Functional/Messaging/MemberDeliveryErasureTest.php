<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Budget\Reminder\PaymentReminder;
use App\Domain\Event\EventLifecycle;
use App\Domain\Guest\Model\PageReply;
use App\Domain\Guest\Reply\GuestAnswers;
use App\Domain\Messaging\EventChanges\EventChangesItem;
use App\Domain\Messaging\EventChanges\EventChangesNotice;
use App\Domain\Messaging\EventChanges\EventDayItem;
use App\Domain\Messaging\EventChanges\EventDayNotice;
use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Domain\Messaging\GuestReplies\GuestRepliesItem;
use App\Domain\Messaging\GuestReplies\GuestRepliesPush;
use App\Domain\Messaging\GuestReplies\GuestRepliesSummary;
use App\Domain\Messaging\Interfaces\ForgetsSendsInterface;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\MemberNotices\MemberDeliveryEraser;
use App\Domain\Messaging\NotificationRegistry;
use App\Domain\Messaging\Webhook\MailWebhook;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\User;
use App\Enum\GuestInvitationMethod;
use App\Enum\GuestReply;
use App\Enum\SeededRole;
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

final class MemberDeliveryErasureTest extends MessagingTestCase
{
    use ClockSensitiveTrait;

    private const string SENT = '2027-03-01 09:00:00';

    private const string SUMMARY = '2027-03-02 08:00:00';

    private const string DAY_BEFORE = '2027-05-28 03:53:00';

    private const string DUE = '2027-05-29 08:00:00';

    /** A guest's own receipt and the accounts' codes are written along the way, and are not this job's. */
    private const string OURS = "type ~ '^(event_changes|event_day|guest_replies)[.]'";

    private User $ada;

    private Event $event;

    protected function setUp(): void
    {
        self::mockTime(new DateTimeImmutable(self::SENT));
        parent::setUp();
        $this->ada = $this->member('ada', SeededRole::Admin);
        $this->ada->setTimezone('UTC');
        $this->owner->setTimezone('UTC');
        $this->event = $this->event('2027-09-01');
        $this->event->makeLive(new DateTimeImmutable(self::SENT));
        self::em()->flush();
    }

    #[Test]
    public function bothKindsGoWithTheirSendsAndTheBellStays(): void
    {
        $this->reply('Tomi Bello');
        $this->pauseAndResume();
        self::mockTime(new DateTimeImmutable(self::SUMMARY));
        self::runUntilIdle();
        self::assertSame(
            [EventChangesItem::NAME, EventChangesNotice::NAME, EventDayItem::NAME, EventDayNotice::NAME, GuestRepliesItem::NAME, GuestRepliesPush::NAME, GuestRepliesSummary::NAME],
            self::connection()->fetchFirstColumn('SELECT DISTINCT type FROM notification_deliveries WHERE ' . self::OURS . ' ORDER BY type'),
        );
        $before = [self::deliveries(), self::sends()];
        $items = self::rowCount('SELECT COUNT(*) FROM notification_items');

        self::assertSame('Erased 0 delivery records and 0 sends.', self::runAt(self::DAY_BEFORE));
        self::assertSame($before, [self::deliveries(), self::sends()]);

        self::assertSame(Str\format('Erased %d delivery records and %d sends.', $before[0], $before[1]), self::runAt(self::DUE));
        self::assertSame([0, 0, $items], [self::deliveries(), self::sends(), self::rowCount('SELECT COUNT(*) FROM notification_items')]);
        self::assertSame('Erased 0 delivery records and 0 sends.', self::runAt(self::DUE));
    }

    /** @return iterable<string, array{string}> */
    public static function failures(): iterable
    {
        yield 'out of retries' => ['failed'];
        yield 'cancelled' => ['cancelled'];
    }

    #[Test]
    #[DataProvider('failures')]
    public function oneThatNeverWentGoesFromTheMomentItEnded(string $outcome): void
    {
        $this->reply('Tomi Bello');
        self::runUntilIdle();
        self::connection()->executeStatement('DELETE FROM scheduled_notifications WHERE type <> :summary', ['summary' => GuestRepliesSummary::NAME]);
        self::mockTime(new DateTimeImmutable(self::SUMMARY));

        if ('cancelled' === $outcome) {
            foreach (self::connection()->fetchFirstColumn('SELECT cancellation_key FROM scheduled_notifications') as $key) {
                self::scheduler()->cancel(Type\string()->coerce($key));
            }
        }

        self::sender()->failuresLeft = 100;
        for ($attempt = 1; $attempt <= 6; ++$attempt) {
            self::runUntilIdle();
            self::connection()->executeStatement("UPDATE notification_deliveries SET next_attempt_at = :now WHERE status = 'pending'", ['now' => self::SUMMARY]);
        }

        self::assertSame('failed' === $outcome ? 2 : 0, self::rowCount("SELECT COUNT(*) FROM notification_deliveries WHERE status = 'failed'"));
        self::runAt(self::DAY_BEFORE);
        self::assertSame(2, self::sends());
        self::runAt(self::DUE);
        self::assertSame([0, 0], [self::deliveries(), self::sends()]);
    }

    #[Test]
    public function aSupersededSendGoesFromWhenItWasReplaced(): void
    {
        self::service(EventLifecycle::class)->pause($this->event, $this->owner);
        self::mockTime(new DateTimeImmutable('2027-03-10 09:00:00'));
        self::service(EventLifecycle::class)->resume($this->event, $this->owner);
        self::runUntilIdle();
        $superseded = "SELECT COUNT(*) FROM scheduled_notifications WHERE status = 'cancelled' AND " . self::OURS;
        $counts = [self::rowCount($superseded), self::deliveries()];
        self::assertGreaterThan(0, $counts[0]);

        self::runAt('2027-06-05 03:53:00');
        self::assertSame($counts, [self::rowCount($superseded), self::deliveries()], 'counted from when it was replaced');

        self::runAt('2027-06-07 03:53:00');
        self::assertSame([0, 0, 0], [self::rowCount($superseded), self::deliveries(), self::sends()]);
    }

    #[Test]
    public function oneStillBeingRetriedGoesOutAndKeepsNobodyElses(): void
    {
        $this->reply('Tomi Bello');
        self::runUntilIdle();
        $waiting = Type\string()->coerce(self::scalar('SELECT id FROM notification_deliveries WHERE type = :type AND recipient_id = :ada', ['type' => GuestRepliesItem::NAME, 'ada' => $this->ada->getId()->toRfc4122()]));
        self::connection()->executeStatement('DELETE FROM scheduled_notifications WHERE type <> :type', ['type' => GuestRepliesItem::NAME]);
        self::connection()->executeStatement("UPDATE notification_deliveries SET status = 'pending', finished_at = NULL, attempts = 1, next_attempt_at = '2027-06-10 09:00:00' WHERE id = :id", ['id' => $waiting]);

        self::runAt(self::DUE);
        self::assertSame([$waiting], self::connection()->fetchFirstColumn('SELECT id FROM notification_deliveries'));
        self::assertSame(1, self::sends());

        self::mockTime(new DateTimeImmutable('2027-06-10 09:00:00'));
        self::runUntilIdle();
        self::assertSame('sent', self::scalar('SELECT status FROM notification_deliveries WHERE id = :id', ['id' => $waiting]));

        self::runAt('2027-09-05 03:53:00');
        self::assertSame([1, 1], [self::deliveries(), self::sends()], 'counted from the last attempt');
        self::runAt('2027-09-07 03:53:00');
        self::assertSame([0, 0], [self::deliveries(), self::sends()]);
    }

    #[Test]
    public function aLateReportNeitherRestartsTheClockNorBringsADeliveryBack(): void
    {
        $this->pauseAndResume();
        $delivery = Type\string()->coerce(self::scalar("SELECT id FROM notification_deliveries WHERE type = :type AND channel = 'email' AND status = 'sent' LIMIT 1", ['type' => EventChangesNotice::NAME]));

        self::mockTime(new DateTimeImmutable('2027-05-27 12:00:00'));
        self::report('Delivery', $delivery);
        self::assertSame('delivered', self::scalar('SELECT provider_report FROM notification_deliveries WHERE id = :id', ['id' => $delivery]));
        self::runAt(self::DUE);
        self::assertSame(0, self::deliveries());

        self::report('Bounce', $delivery);
        self::runUntilIdle();
        self::assertSame([0, 0], [self::deliveries(), self::sends()]);
    }

    #[Test]
    public function theFirstRunTakesTheBacklogInBatchesAndLeavesTheRecent(): void
    {
        $this->reply('Tomi Bello');
        $this->pauseAndResume();
        self::mockTime(new DateTimeImmutable(self::SUMMARY));
        self::runUntilIdle();
        $overdue = [self::deliveries(), self::sends()];

        self::mockTime(new DateTimeImmutable('2027-08-01 12:00:00'));
        $this->reply('Kemi Ade');
        self::runUntilIdle();
        $recent = [self::deliveries() - $overdue[0], self::sends() - $overdue[1]];
        self::assertGreaterThan(0, $recent[0]);

        $eraser = self::service(MemberDeliveryEraser::class);
        self::assertSame($overdue, [$eraser->eraseDeliveries(2), $eraser->eraseSends(2)]);
        self::assertSame([0, 0], [$eraser->eraseDeliveries(2), $eraser->eraseSends(2)]);
        self::assertSame($recent, [self::deliveries(), self::sends()]);
    }

    #[Test]
    public function theNextSummaryRepeatsNothingAnErasedOneTold(): void
    {
        $this->reply('Tomi Bello');
        self::mockTime(new DateTimeImmutable(self::SUMMARY));
        self::runUntilIdle();
        self::runAt('2027-06-20 03:53:00');
        self::assertSame(0, self::deliveries());

        self::mockTime(new DateTimeImmutable('2027-06-20 09:00:00'));
        $this->reply('Kemi Ade');
        self::mockTime(new DateTimeImmutable('2027-06-21 08:00:00'));
        self::runUntilIdle();

        $emails = Vec\values(Vec\filter(self::sender()->sent, fn (array $sent): bool => $sent['recipient']->id->equals($this->ada->getId())));
        self::assertCount(2, $emails);
        self::assertStringContainsString("Coming: 1\nKemi Ade\n", $emails[1]['notification']->body);
        self::assertStringNotContainsString('Tomi Bello', $emails[1]['notification']->body);
    }

    #[Test]
    #[DataProvider('keptTypes')]
    public function whatOtherFeaturesReadStays(string $type): void
    {
        $this->pauseAndResume();
        self::connection()->executeStatement('DELETE FROM scheduled_notifications WHERE type <> :item', ['item' => EventChangesItem::NAME]);
        self::connection()->executeStatement('UPDATE notification_deliveries SET type = :type', ['type' => $type]);
        self::connection()->executeStatement('UPDATE scheduled_notifications SET type = :type', ['type' => $type]);
        $rows = 'SELECT (SELECT COUNT(*) FROM notification_deliveries) + (SELECT COUNT(*) FROM scheduled_notifications)';
        $before = self::rowCount($rows);
        self::assertGreaterThan(0, $before);

        self::runAt('2028-03-01 03:53:00');

        self::assertSame($before, self::rowCount($rows));
    }

    /** @return iterable<string, array{string}> */
    public static function keptTypes(): iterable
    {
        yield 'a payment reminder finds its own past sends' => [PaymentReminder::NAME];
        yield 'a guest message is their conversation' => [GuestMessageNotice::NAME];
    }

    #[Test]
    public function onlyEventUpdatesAndGuestRepliesAreErasedThisWay(): void
    {
        $names = Vec\map(
            Vec\filter(self::service(NotificationRegistry::class)->types(), static fn (NotificationTypeInterface $type): bool => $type instanceof ForgetsSendsInterface),
            static fn (NotificationTypeInterface $type): string => $type->name(),
        );

        self::assertEqualsCanonicalizing(
            [EventChangesItem::NAME, EventChangesNotice::NAME, EventDayItem::NAME, EventDayNotice::NAME, GuestRepliesItem::NAME, GuestRepliesPush::NAME, GuestRepliesSummary::NAME],
            $names,
        );
    }

    #[Test]
    public function theJobRunsEveryDay(): void
    {
        self::assertContains(
            '53 3 * * * php /app/bin/console app:erase-member-deliveries --no-interaction',
            Str\split(File\read(__DIR__ . '/../../../config/crontab'), "\n"),
        );
    }

    private function pauseAndResume(): void
    {
        self::service(EventLifecycle::class)->pause($this->event, $this->owner);
        self::runUntilIdle();
        self::service(EventLifecycle::class)->resume($this->event, $this->owner);
        self::runUntilIdle();
    }

    private function reply(string $name): void
    {
        $guest = Guest::listed($this->event, $name, Str\lowercase($name), null, null, null, Str\pad_right(Str\replace(Uuid::v4()->toBase58(), '1', 'x'), 43, 'a'), Uuid::v4()->toRfc4122());
        $guest->invite(GuestInvitationMethod::InPerson, new DateTimeImmutable(self::SENT), null);
        self::em()->persist($guest);
        self::em()->flush();
        self::service(GuestAnswers::class)->answer($guest, GuestReply::Coming, new PageReply([], null));
    }

    private static function report(string $kind, string $delivery): void
    {
        self::service(MailWebhook::class)->receive(['RecordType' => $kind, 'Type' => 'HardBounce', 'Email' => 'ada@example.test', 'Metadata' => ['delivery' => $delivery]]);
    }

    private static function deliveries(): int
    {
        return self::rowCount('SELECT COUNT(*) FROM notification_deliveries WHERE ' . self::OURS);
    }

    private static function sends(): int
    {
        return self::rowCount('SELECT COUNT(*) FROM scheduled_notifications WHERE ' . self::OURS);
    }

    private static function runAt(string $at): string
    {
        self::mockTime(new DateTimeImmutable($at));
        $tester = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find('app:erase-member-deliveries'));
        self::assertSame(Command::SUCCESS, $tester->execute([]));

        return Str\trim($tester->getDisplay());
    }
}
