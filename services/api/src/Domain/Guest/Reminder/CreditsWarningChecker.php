<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Messaging\Http\NotificationItemSerialiser;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Domain\Messaging\UnreadCounter;
use App\Domain\User\Mail\AccountLanguage;
use App\Entity\CreditsWarning;
use App\Entity\Event;
use App\Entity\NotificationItem;
use App\Entity\User;
use App\Enum\EventStatus;
use App\Enum\NotificationChannel;
use App\Enum\Permission;
use App\Enum\RealtimeTopic;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Realtime\RealtimePublisher;
use App\Repository\SubscriptionRepository;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Warns 48 hours ahead of an automatic send the free credits cannot cover with every send due before it, once per send, and clears it once covered, gone or texting nobody (sc-163882). */
final readonly class CreditsWarningChecker
{
    public const string AHEAD = 'PT48H';

    private const string DATETIME = 'Y-m-d H:i:s';

    public function __construct(
        private AutomaticCredits $automaticCredits,
        private SubscriptionRepository $subscriptionRepository,
        private NotificationScheduler $notificationScheduler,
        private RealtimePublisher $realtimePublisher,
        private UnreadCounter $unreadCounter,
        private Connection $connection,
        private EntityManagerInterface $entityManager,
        private MembershipDirectoryInterface $membershipDirectory,
        private CreditsWarningNotice $creditsWarningNotice,
        private AccountLanguage $accountLanguage,
        private ClockInterface $clock,
    ) {
    }

    /** @return list<string> */
    public function organisations(): array
    {
        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            <<<'SQL'
                SELECT organisation_id FROM events
                WHERE status = :live AND deleted_at IS NULL AND starts_at_utc > :now
                UNION
                SELECT organisation_id FROM credits_warnings WHERE cleared_at IS NULL
                SQL,
            ['live' => EventStatus::Live->value, 'now' => $this->clock->now()->setTimezone(new DateTimeZone('UTC'))->format(self::DATETIME)],
        ));
    }

    public function check(Uuid $organisationId): void
    {
        $now = $this->clock->now();
        $until = $now->add(new DateInterval(self::AHEAD));
        $free = $this->free($organisationId);
        $standing = $this->standing($organisationId);
        $seen = [];
        $taken = 0;

        foreach ($this->sends($organisationId, $now) as $send) {
            $taken += $send['credits'];
            $key = self::matching($standing, $send['event']->getId()->toRfc4122(), $send['row'], $send['rules']);
            $short = $send['credits'] > 0 && $free < $taken;
            $warning = $standing[$key] ?? null;

            if (0 === $send['credits']) {
                continue;
            }

            $seen[$key] = true;

            if (null === $warning) {
                if ($short && $send['at'] <= $until) {
                    $this->raise($send['event'], $send['row'], $send['rules'][0], $send['at'], $send['credits'], $now);
                }

                continue;
            }

            if (null !== $warning['cleared_at']) {
                continue;
            }

            if (!$short) {
                $this->clear($warning, $now);

                continue;
            }

            if ($warning['sends_at'] !== $send['at']->setTimezone(new DateTimeZone('UTC'))->format(self::DATETIME) || $warning['credits'] !== $send['credits']) {
                $this->update($warning, $send['at'], $send['credits']);
            }
        }

        foreach ($standing as $key => $warning) {
            if (null === $warning['cleared_at'] && !isset($seen[$key])) {
                $this->clear($warning, $now);
            }
        }
    }

    /** @return list<array{event: Event, row: string, rules: non-empty-list<string>, at: DateTimeImmutable, credits: int}> in the order they go */
    private function sends(Uuid $organisationId, DateTimeImmutable $now): array
    {
        $ids = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT id FROM events WHERE organisation_id = :organisation AND status = :live AND deleted_at IS NULL AND starts_at_utc > :now',
            ['organisation' => $organisationId->toRfc4122(), 'live' => EventStatus::Live->value, 'now' => $now->setTimezone(new DateTimeZone('UTC'))->format(self::DATETIME)],
        ));
        $sends = [];

        foreach ($ids as $id) {
            $event = $this->entityManager->find(Event::class, Uuid::fromString($id));

            if (null === $event) {
                continue;
            }

            $times = EventTimes::of($event);

            foreach ($this->automaticCredits->sends($event) as $send) {
                $reminders = AnswerReminders::REMINDERS === $send['row'];
                $trigger = $reminders ? AnswerReminderDates::trigger($send['day']) : BeforeYouComes::trigger($send['day']);
                $at = $trigger->dueAt($times);

                if ($at <= $now) {
                    continue;
                }

                $rules = $send['rules'];

                if ([] === $rules) {
                    continue;
                }

                $sends[] = ['event' => $event, 'row' => $send['row'], 'rules' => $rules, 'at' => $at, 'credits' => $send['credits']];
            }
        }

        return Vec\sort($sends, static fn (array $a, array $b): int => [$a['at'], $a['event']->getId()->toRfc4122(), $a['row']] <=> [$b['at'], $b['event']->getId()->toRfc4122(), $b['row']]);
    }

    private function free(Uuid $organisationId): int
    {
        $account = $this->subscriptionRepository->findCurrentOf($organisationId)->getBillingAccount()->getId();
        $row = Type\shape(['credit_balance' => Type\int(), 'credits_held' => Type\int()])->coerce($this->connection->fetchAssociative(
            'SELECT credit_balance, credits_held FROM billing_accounts WHERE id = :id',
            ['id' => $account->toRfc4122()],
        ));

        return $row['credit_balance'] - $row['credits_held'];
    }

    /** @return array<string, array{id: string, event_id: string, sends_at: string, credits: int, cleared_at: ?string}> */
    private function standing(Uuid $organisationId): array
    {
        $rows = $this->connection->fetchAllAssociative(
            'SELECT id, event_id, message, send, sends_at, credits, cleared_at FROM credits_warnings WHERE organisation_id = :organisation',
            ['organisation' => $organisationId->toRfc4122()],
        );

        return Dict\from_entries(Vec\map($rows, static function (array $row): array {
            $row = Type\shape([
                'id' => Type\string(),
                'event_id' => Type\string(),
                'message' => Type\string(),
                'send' => Type\string(),
                'sends_at' => Type\string(),
                'credits' => Type\int(),
                'cleared_at' => Type\nullable(Type\string()),
            ])->coerce($row);

            return [self::key($row['event_id'], $row['message'], $row['send']), Dict\select_keys($row, ['id', 'event_id', 'sends_at', 'credits', 'cleared_at'])];
        }));
    }

    private function raise(Event $event, string $message, string $send, DateTimeImmutable $at, int $credits, DateTimeImmutable $now): void
    {
        $id = Uuid::v7();
        $organisationId = $event->getOrganisation()->getId();
        $raised = $this->connection->transactional(fn (): bool => $this->raiseIn($id, $event, $message, $send, $at, $credits, $now));

        if ($raised) {
            $this->realtimePublisher->publish(RealtimeTopic::EventMessages, $event->getId()->toRfc4122(), []);
        }
    }

    /** The row and the notices it causes commit together, so a failure between them leaves no warning that tells nobody. */
    private function raiseIn(Uuid $id, Event $event, string $message, string $send, DateTimeImmutable $at, int $credits, DateTimeImmutable $now): bool
    {
        $organisationId = $event->getOrganisation()->getId();
        $raised = $this->connection->executeStatement(
            <<<'SQL'
                INSERT INTO credits_warnings (id, organisation_id, event_id, message, send, sends_at, credits, raised_at)
                VALUES (:id, :organisation, :event, :row, :send, :sends_at, :credits, :now)
                ON CONFLICT (event_id, message, send) DO NOTHING
                SQL,
            [
                'id' => $id->toRfc4122(),
                'organisation' => $organisationId->toRfc4122(),
                'event' => $event->getId()->toRfc4122(),
                'row' => $message,
                'send' => $send,
                'sends_at' => $at->setTimezone(new DateTimeZone('UTC'))->format(self::DATETIME),
                'credits' => $credits,
                'now' => $now->setTimezone(new DateTimeZone('UTC'))->format(self::DATETIME),
            ],
        );

        if (0 === $raised) {
            return false;
        }

        $this->notificationScheduler->schedule(
            CreditsWarningNotice::NAME,
            self::noticeKey($id->toRfc4122(), CreditsWarningNotice::BILLING),
            $id->toRfc4122(),
            Trigger::at($now),
            Audience::membersWithPermission($organisationId, Permission::BillingManage),
            CreditsWarningNotice::payload($id, CreditsWarningNotice::BILLING),
            $event,
        );

        $madeLiveBy = $event->getMadeLiveBy();

        // A member who made the event live and manages billing is told once, as a billing manager.
        if (null !== $madeLiveBy && true !== $this->membershipDirectory->grantsIn($madeLiveBy, $organisationId)?->holds(Permission::BillingManage)) {
            $this->notificationScheduler->schedule(
                CreditsWarningNotice::NAME,
                self::noticeKey($id->toRfc4122(), CreditsWarningNotice::MADE_LIVE),
                $id->toRfc4122(),
                Trigger::at($now),
                Audience::members($organisationId, [$madeLiveBy->getId()]),
                CreditsWarningNotice::payload($id, CreditsWarningNotice::MADE_LIVE),
                $event,
            );
        }

        return true;
    }

    /** @param array{id: string, event_id: string, sends_at: string, credits: int, cleared_at: ?string} $warning */
    private function clear(array $warning, DateTimeImmutable $now): void
    {
        $removed = $this->connection->transactional(fn (): array => $this->clearIn($warning['id'], $now));

        foreach ($removed as $row) {
            $user = $this->entityManager->find(User::class, Uuid::fromString($row['user_id']));

            if (null !== $user) {
                $this->realtimePublisher->publish(RealtimeTopic::UserNotifications, $row['user_id'], ['removedId' => $row['id'], ...$this->unreadCounter->count($user)->toArray()]);
            }
        }

        $this->realtimePublisher->publish(RealtimeTopic::EventMessages, $warning['event_id'], []);
    }

    /** @return list<array{id: string, user_id: string}> the bell items removed */
    private function clearIn(string $warningId, DateTimeImmutable $now): array
    {
        $this->connection->executeStatement(
            'UPDATE credits_warnings SET cleared_at = :now WHERE id = :id AND cleared_at IS NULL',
            ['now' => $now->setTimezone(new DateTimeZone('UTC'))->format(self::DATETIME), 'id' => $warningId],
        );

        foreach ([CreditsWarningNotice::BILLING, CreditsWarningNotice::MADE_LIVE] as $reader) {
            $this->notificationScheduler->cancel(self::noticeKey($warningId, $reader));
        }

        $removed = $this->connection->fetchAllAssociative(
            <<<'SQL'
                DELETE FROM notification_items
                WHERE id IN (SELECT id FROM notification_deliveries WHERE type = :type AND source_id = :source AND channel = :bell)
                RETURNING id, user_id
                SQL,
            ['type' => CreditsWarningNotice::NAME, 'source' => $warningId, 'bell' => NotificationChannel::InApp->value],
        );

        return Vec\map($removed, static fn (array $row): array => Type\shape(['id' => Type\string(), 'user_id' => Type\string()])->coerce($row));
    }

    /**
     * A moved send keeps its warning: the row, and each bell item's line, take the new date, and an item stays read or unread as it was (sc-163882).
     *
     * @param array{id: string, event_id: string, sends_at: string, credits: int, cleared_at: ?string} $warning
     */
    private function update(array $warning, DateTimeImmutable $at, int $credits): void
    {
        $rewritten = $this->connection->transactional(function () use ($warning, $at, $credits): array {
            $this->connection->update('credits_warnings', ['sends_at' => $at->setTimezone(new DateTimeZone('UTC'))->format(self::DATETIME), 'credits' => $credits], ['id' => $warning['id']]);
            $row = $this->entityManager->find(CreditsWarning::class, Uuid::fromString($warning['id']));

            if (null === $row) {
                return [];
            }

            $this->entityManager->refresh($row);
            $items = $this->connection->fetchAllAssociative(
                <<<'SQL'
                    SELECT i.id, i.user_id FROM notification_items i
                    JOIN notification_deliveries d ON d.id = i.id
                    WHERE d.type = :type AND d.source_id = :source AND d.channel = :bell
                    SQL,
                ['type' => CreditsWarningNotice::NAME, 'source' => $warning['id'], 'bell' => NotificationChannel::InApp->value],
            );
            $rewritten = [];

            foreach ($items as $item) {
                $item = Type\shape(['id' => Type\string(), 'user_id' => Type\string()])->coerce($item);
                $user = $this->entityManager->find(User::class, Uuid::fromString($item['user_id']));

                if (null === $user) {
                    continue;
                }

                $line = $this->creditsWarningNotice->bellLine($row, $this->accountLanguage->of($user));
                $this->connection->executeStatement('UPDATE notification_items SET lines = :lines WHERE id = :id', ['lines' => Json\encode([$line]), 'id' => $item['id']]);
                $rewritten[] = [$item['id'], $user];
            }

            return $rewritten;
        });

        foreach ($rewritten as [$id, $user]) {
            $item = $this->entityManager->find(NotificationItem::class, Uuid::fromString($id));

            if (null === $item) {
                continue;
            }

            $this->entityManager->refresh($item);
            $this->realtimePublisher->publish(RealtimeTopic::UserNotifications, $user->getId()->toRfc4122(), [
                'updated' => NotificationItemSerialiser::item($item, true),
                ...$this->unreadCounter->count($user)->toArray(),
            ]);
        }

        $this->realtimePublisher->publish(RealtimeTopic::EventMessages, $warning['event_id'], []);
    }

    /**
     * A day planned by several rules is one send, so its warning is the one standing under any of them, still standing before cleared; with none, its first rule's (sc-163882).
     *
     * @param array<string, array{cleared_at: ?string, ...}> $standing
     * @param non-empty-list<string> $rules
     */
    private static function matching(array $standing, string $eventId, string $message, array $rules): string
    {
        $keys = Vec\map($rules, static fn (string $rule): string => self::key($eventId, $message, $rule));

        return Iter\search($keys, static fn (string $key): bool => isset($standing[$key]) && null === $standing[$key]['cleared_at'])
            ?? Iter\search($keys, static fn (string $key): bool => isset($standing[$key]))
            ?? $keys[0];
    }

    private static function key(string $eventId, string $message, string $send): string
    {
        return Str\join([$eventId, $message, $send], '|');
    }

    private static function noticeKey(string $warningId, string $reader): string
    {
        return Str\format('credits-warning:%s:%s', $warningId, $reader);
    }
}
