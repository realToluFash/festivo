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
use Doctrine\DBAL\ParameterType;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/**
 * @phpstan-type Warning array{id: string, event_id: string, message: string, sends: non-empty-list<string>, sends_at: string, credits: int, cleared_at: ?string, send_missing: bool}
 * @phpstan-type Send array{event: Event, row: string, rules: non-empty-list<string>, at: DateTimeImmutable, credits: int}
 */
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
        private NotificationItemSerialiser $notificationItemSerialiser,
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
                SELECT organisation_id FROM credits_warnings
                WHERE cleared_at IS NULL OR sends_at > :now
                    OR (send_missing AND event_id IN (SELECT id FROM events WHERE starts_at_utc > :now AND deleted_at IS NULL))
                SQL,
            ['live' => EventStatus::Live->value, 'now' => self::utc($this->clock->now())],
        ));
    }

    public function check(Uuid $organisationId): void
    {
        $hold = 'credits-warnings:' . $organisationId->toRfc4122();

        if (true !== $this->connection->fetchOne('SELECT pg_try_advisory_lock(hashtextextended(:hold, 0))', ['hold' => $hold])) {
            return;
        }

        try {
            $this->checkHeld($organisationId);
        } finally {
            $this->connection->executeStatement('SELECT pg_advisory_unlock(hashtextextended(:hold, 0))', ['hold' => $hold]);
        }
    }

    private function checkHeld(Uuid $organisationId): void
    {
        $now = $this->clock->now();
        $until = $now->add(new DateInterval(self::AHEAD));
        $free = $this->free($organisationId);
        $standing = $this->standing($organisationId, $now);
        $sends = $this->sends($organisationId, $now);
        $matched = self::matching($standing, $sends);
        $kept = [];
        $updates = [];
        $follows = [];
        $raises = [];
        $taken = 0;

        foreach ($sends as $i => $send) {
            $taken += $send['credits'];
            $short = $send['credits'] > 0 && $free < $taken;
            $warning = $matched[$i] ?? null;

            if (null === $warning) {
                if ($short && $send['at'] <= $until) {
                    $raises[] = $send;
                }

                continue;
            }

            $moved = $warning['sends_at'] !== self::utc($send['at']) || $warning['credits'] !== $send['credits'] || Json\encode($warning['sends']) !== Json\encode($send['rules']);

            if (null !== $warning['cleared_at']) {
                if ($moved) {
                    $follows[] = [$warning, $send];
                }

                continue;
            }

            if (!$short) {
                continue;
            }

            $kept[$warning['id']] = true;

            if ($moved) {
                $updates[] = [$warning, $send];
            }
        }

        $this->markMissing($standing, $matched, $now);

        foreach ($follows as [$warning, $send]) {
            $this->connection->update('credits_warnings', ['sends_at' => self::utc($send['at']), 'credits' => $send['credits'], 'sends' => Json\encode($send['rules'])], ['id' => $warning['id']]);
        }

        foreach ($standing as $warning) {
            if (null === $warning['cleared_at'] && !isset($kept[$warning['id']])) {
                $this->clear($warning, $now);
            }
        }

        foreach ($updates as [$warning, $send]) {
            $this->update($warning, $send['at'], $send['credits'], Json\encode($send['rules']));
        }

        foreach ($raises as $send) {
            $this->raise($send['event'], $send['row'], Json\encode($send['rules']), $send['at'], $send['credits'], $now);
        }
    }

    /** @return list<Send> in the order they go */
    private function sends(Uuid $organisationId, DateTimeImmutable $now): array
    {
        $ids = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT id FROM events WHERE organisation_id = :organisation AND status = :live AND deleted_at IS NULL AND starts_at_utc > :now',
            ['organisation' => $organisationId->toRfc4122(), 'live' => EventStatus::Live->value, 'now' => self::utc($now)],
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

    /**
     * @param list<Warning>       $standing a send this check cannot see, switched off or paused, has not gone (one that costs no credits is seen) when its time passes, so its warning stays to follow it back
     * @param array<int, Warning> $matched
     */
    private function markMissing(array $standing, array $matched, DateTimeImmutable $now): void
    {
        $seen = Vec\map($matched, static fn (array $warning): string => $warning['id']);

        foreach ($standing as $warning) {
            $missing = !Iter\contains($seen, $warning['id']) && ($warning['send_missing'] || $warning['sends_at'] > self::utc($now));

            if ($missing !== $warning['send_missing']) {
                $this->connection->update('credits_warnings', ['send_missing' => $missing], ['id' => $warning['id']], ['send_missing' => ParameterType::BOOLEAN]);
            }
        }
    }

    /** @return list<Warning> a cleared warning whose send has gone is spent, so it is left out: a later send under the same rule is a new one */
    private function standing(Uuid $organisationId, DateTimeImmutable $now): array
    {
        $rows = $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT id, event_id, message, sends, sends_at, credits, cleared_at, send_missing FROM credits_warnings
                WHERE organisation_id = :organisation AND (
                    cleared_at IS NULL OR sends_at > :now
                    OR (send_missing AND event_id IN (SELECT id FROM events WHERE starts_at_utc > :now AND deleted_at IS NULL))
                )
                ORDER BY cleared_at IS NOT NULL, sends_at
                SQL,
            ['organisation' => $organisationId->toRfc4122(), 'now' => self::utc($now)],
        );

        return Vec\map($rows, static function (array $row): array {
            $row = Type\shape([
                'id' => Type\string(),
                'event_id' => Type\string(),
                'message' => Type\string(),
                'sends' => Type\string(),
                'sends_at' => Type\string(),
                'credits' => Type\int(),
                'cleared_at' => Type\nullable(Type\string()),
                'send_missing' => Type\bool(),
            ])->coerce($row);

            return [...$row, 'sends' => Json\typed($row['sends'], Type\non_empty_vec(Type\string()))];
        });
    }

    private function raise(Event $event, string $message, string $rules, DateTimeImmutable $at, int $credits, DateTimeImmutable $now): void
    {
        $id = Uuid::v7();
        $this->connection->transactional(fn () => $this->raiseIn($id, $event, $message, $rules, $at, $credits, $now));
        $this->realtimePublisher->publish(RealtimeTopic::EventMessages, $event->getId()->toRfc4122(), []);
    }

    /** The row and the notices it causes commit together, so a failure between them leaves no warning that tells nobody. */
    private function raiseIn(Uuid $id, Event $event, string $message, string $rules, DateTimeImmutable $at, int $credits, DateTimeImmutable $now): void
    {
        $organisationId = $event->getOrganisation()->getId();
        $this->connection->executeStatement(
            <<<'SQL'
                INSERT INTO credits_warnings (id, organisation_id, event_id, message, sends, sends_at, credits, raised_at)
                VALUES (:id, :organisation, :event, :row, :sends, :sends_at, :credits, :now)
                SQL,
            [
                'id' => $id->toRfc4122(),
                'organisation' => $organisationId->toRfc4122(),
                'event' => $event->getId()->toRfc4122(),
                'row' => $message,
                'sends' => $rules,
                'sends_at' => self::utc($at),
                'credits' => $credits,
                'now' => self::utc($now),
            ],
        );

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
    }

    /** @param Warning $warning */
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
            ['now' => self::utc($now), 'id' => $warningId],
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

    /** @param Warning $warning */
    private function update(array $warning, DateTimeImmutable $at, int $credits, string $rules): void
    {
        $rewritten = $this->connection->transactional(function () use ($warning, $at, $credits, $rules): array {
            $this->connection->update('credits_warnings', ['sends_at' => self::utc($at), 'credits' => $credits, 'sends' => $rules], ['id' => $warning['id']]);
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
                'updated' => $this->notificationItemSerialiser->item($item, true, CreditsWarningNotice::NAME),
                ...$this->unreadCounter->count($user)->toArray(),
            ]);
        }

        $this->realtimePublisher->publish(RealtimeTopic::EventMessages, $warning['event_id'], []);
    }

    /**
     * @param list<Warning>    $standing
     * @param array<int, Send> $sends
     *
     * @return array<int, Warning> by the send's index
     */
    private static function matching(array $standing, array $sends): array
    {
        $matched = [];
        $taken = [];

        foreach ([true, false] as $sameDay) {
            foreach ($sends as $i => $send) {
                if (isset($matched[$i])) {
                    continue;
                }

                foreach ($standing as $j => $warning) {
                    if (
                        isset($taken[$j])
                        || $warning['event_id'] !== $send['event']->getId()->toRfc4122()
                        || $warning['message'] !== $send['row']
                        || ($sameDay && $warning['sends_at'] !== self::utc($send['at']))
                        || [] === Vec\filter($warning['sends'], static fn (string $rule): bool => Iter\contains($send['rules'], $rule))
                    ) {
                        continue;
                    }

                    $matched[$i] = $warning;
                    $taken[$j] = true;

                    break;
                }
            }
        }

        return $matched;
    }

    private static function utc(DateTimeImmutable $at): string
    {
        return $at->setTimezone(new DateTimeZone('UTC'))->format(self::DATETIME);
    }

    private static function noticeKey(string $warningId, string $reader): string
    {
        return Str\format('credits-warning:%s:%s', $warningId, $reader);
    }
}
