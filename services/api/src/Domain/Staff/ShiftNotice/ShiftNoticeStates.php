<?php

declare(strict_types=1);

namespace App\Domain\Staff\ShiftNotice;

use App\Domain\Messaging\Sms\SmsRecipientZoneResolver;
use App\Domain\Staff\ShiftClock;
use App\Domain\Staff\ShiftNotice\Model\ShiftChange;
use App\Entity\Event;
use App\Entity\StaffMember;
use App\Entity\StaffShift;
use App\Enum\EventPhase;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\ScheduledNotificationStatus;
use App\Enum\ShiftNoticeRoute;
use App\Enum\ShiftTextState;
use App\Enum\SmsFailureReason;
use App\Repository\StaffMemberRepository;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/**
 * Where a person's change notice stands, for the roster's Briefing column: null before their briefing went and whenever nothing has reached them, so the row stays sc-3917's (sc-4333). One by text reads `quiet` while held for quiet hours, `told` once Twilio reports it sent, and `failed` with why while it was not delivered and the row still reads Changed since sent, or while the last reminder could not go for want of credits or of a price. A call-off or **End now** by text reads `told` only once Twilio reports it sent, at that time, `failed` once it was not delivered, and nothing while Twilio has not reported (sc-96965). A date line's values are days, not instants.
 *
 * @phpstan-type Known array{waiting: array<string, string>, sent: array<string, string>, concluded: array<string, string>, held: array<string, array{at: string, address: string}>, texts: array<string, array{state: string, reason: ?string, code: ?string, at: ?string, change: bool, concluded: bool}>, routes: array<string, ShiftNoticeRoute>}
 */
final readonly class ShiftNoticeStates
{
    public function __construct(
        private Connection $connection,
        private ToldShifts $toldShifts,
        private ShiftNoticeReach $shiftNoticeReach,
        private StaffMemberRepository $staffMemberRepository,
        private ClockInterface $clock,
    ) {
    }

    /** @return Known each by the person's id */
    public function ofEvent(Event $event): array
    {
        $eventId = $event->getId()->toRfc4122();
        $waiting = $this->connection->fetchAllKeyValue(
            "SELECT split_part(source_id, ':', 1), due_at FROM scheduled_notifications WHERE type = :type AND event_id = :event AND status = :pending",
            ['type' => ShiftChangeNotice::NAME, 'event' => $eventId, 'pending' => ScheduledNotificationStatus::Pending->value],
        );
        $sent = $this->connection->fetchAllKeyValue(
            "SELECT split_part(source_id, ':', 1), MAX(finished_at) FROM notification_deliveries WHERE type = :type AND event_id = :event AND status = :sent AND channel = :push GROUP BY 1",
            ['type' => ShiftChangeNotice::NAME, 'event' => $eventId, 'sent' => NotificationDeliveryStatus::Sent->value, 'push' => NotificationChannel::Push->value],
        );
        $concluded = $this->connection->fetchAllAssociative(
            'SELECT DISTINCT ON (source_id) source_id, finished_at FROM notification_deliveries WHERE type = :type AND event_id = :event AND status = :sent AND channel = :push ORDER BY source_id, finished_at DESC',
            ['type' => ShiftConcludedNotice::NAME, 'event' => $eventId, 'sent' => NotificationDeliveryStatus::Sent->value, 'push' => NotificationChannel::Push->value],
        );
        $held = $this->connection->fetchAllAssociative(
            'SELECT DISTINCT ON (recipient_id) recipient_id, next_attempt_at, address FROM notification_deliveries WHERE type = :type AND event_id = :event AND status = :pending AND channel = :sms AND address IS NOT NULL AND next_attempt_at > :now ORDER BY recipient_id, next_attempt_at',
            ['type' => ShiftChangeNotice::NAME, 'event' => $eventId, 'pending' => NotificationDeliveryStatus::Pending->value, 'sms' => NotificationChannel::Sms->value, 'now' => $this->clock->now()->format('Y-m-d H:i:s')],
        );
        $texts = $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT DISTINCT ON (t.staff_member_id) t.staff_member_id, t.state, t.reason, COALESCE(t.code, d.provider_code) AS code, t.settled_at, d.type
                FROM shift_texts t
                JOIN staff_members m ON m.id = t.staff_member_id
                LEFT JOIN notification_deliveries d ON d.id = t.delivery_id
                WHERE m.event_id = :event
                ORDER BY t.staff_member_id, t.created_at DESC, t.id DESC
                SQL,
            ['event' => $eventId],
        );

        return [
            'waiting' => Type\dict(Type\string(), Type\string())->coerce($waiting),
            'sent' => Type\dict(Type\string(), Type\string())->coerce($sent),
            'concluded' => Dict\pull(
                $concluded,
                static fn (array $row): string => Type\string()->coerce($row['finished_at']),
                static fn (array $row): string => Type\string()->coerce($row['source_id']),
            ),
            'held' => Dict\pull(
                $held,
                static fn (array $row): array => ['at' => Type\string()->coerce($row['next_attempt_at']), 'address' => Type\string()->coerce($row['address'])],
                static fn (array $row): string => Type\string()->coerce($row['recipient_id']),
            ),
            'texts' => Dict\pull(
                $texts,
                static fn (array $row): array => [
                    'state' => Type\string()->coerce($row['state']),
                    'reason' => Type\nullable(Type\string())->coerce($row['reason']),
                    'code' => Type\nullable(Type\string())->coerce($row['code']),
                    'at' => Type\nullable(Type\string())->coerce($row['settled_at']),
                    'change' => ShiftChangeNotice::NAME === $row['type'],
                    'concluded' => ShiftConcludedNotice::NAME === $row['type'],
                ],
                static fn (array $row): string => Type\string()->coerce($row['staff_member_id']),
            ),
            'routes' => $this->shiftNoticeReach->routes($event, $this->staffMemberRepository->findOnEvent($event)),
        ];
    }

    /**
     * @param list<StaffShift> $shifts the person's shifts
     * @param ?Known           $known  the event's, read when null
     *
     * @return ?array<string, mixed>
     */
    public function of(StaffMember $entry, array $shifts, ?array $known = null): ?array
    {
        if (null === $entry->getTold()) {
            return null;
        }

        $event = $entry->getEvent();
        $id = $entry->getId()->toRfc4122();
        $known ??= $this->ofEvent($event);
        $goesAt = $known['waiting'][$id] ?? null;
        $zone = new DateTimeZone($event->getTimeZone());
        $concluded = $known['concluded'][$id] ?? null;
        $ending = EventPhase::calledOff($event->getEndedAt(), $event->getStartsAt()) ? ShiftConcludedNotice::CALLED_OFF : ShiftConcludedNotice::ENDED;

        if (null !== $concluded) {
            return ['state' => 'told', 'at' => self::instant($concluded)->setTimezone($zone)->format(\DATE_ATOM), 'channel' => 'push', 'ending' => $ending];
        }

        $text = $known['texts'][$id] ?? null;

        if (null !== $text && $text['concluded']) {
            return match ($text['state']) {
                ShiftTextState::Sent->value => ['state' => 'told', 'at' => self::instant(Type\string()->coerce($text['at']))->setTimezone($zone)->format(\DATE_ATOM), 'channel' => 'text', 'ending' => $ending],
                ShiftTextState::NotDelivered->value => self::failed($text['reason'], $text['code']),
                default => null,
            };
        }

        if (null !== $goesAt && $this->route($entry, $known)->reaches()) {
            return [
                'state' => 'waiting',
                'goesAt' => self::instant($goesAt)->setTimezone($zone)->format(\DATE_ATOM),
                'changes' => Vec\map($this->toldShifts->changesOf($entry, $shifts, null), static fn (ShiftChange $change): array => self::change($change, $event)),
            ];
        }

        $held = $known['held'][$id] ?? null;

        if (null !== $held) {
            $at = self::instant($held['at']);

            return ['state' => 'quiet', 'goesAt' => $at->setTimezone(SmsRecipientZoneResolver::releasedIn($held['address'], $zone, $at))->format(\DATE_ATOM)];
        }

        $changed = [] !== $this->toldShifts->changesOf($entry, $shifts);
        $sentAt = $known['sent'][$id] ?? null;
        $textAt = null === $text || null === $text['at'] ? null : self::instant($text['at']);
        $briefedAt = $entry->getBriefCopyAt();
        $textIsLast = null !== $textAt && (null === $sentAt || self::instant($sentAt) < $textAt) && (null === $briefedAt || $textAt > $briefedAt);

        if ($textIsLast && null !== $text) {
            if (ShiftTextState::NotDelivered->value === $text['state']) {
                return $changed || !$text['change'] ? self::failed($text['reason'], $text['code']) : null;
            }

            return ShiftTextState::Sent->value === $text['state'] && !$changed
                ? ['state' => 'told', 'at' => $textAt->setTimezone($zone)->format(\DATE_ATOM), 'channel' => 'text', 'ending' => null]
                : null;
        }

        if (null === $sentAt || (null !== $briefedAt && self::instant($sentAt) <= $briefedAt) || $changed) {
            return null;
        }

        return ['state' => 'told', 'at' => self::instant($sentAt)->setTimezone($zone)->format(\DATE_ATOM), 'channel' => 'push', 'ending' => null];
    }

    /**
     * How a change notice reaches them (ShiftNoticeReach); the roster, the removal question and the card's count read it.
     *
     * @param ?Known $known the event's, read when null
     */
    public function route(StaffMember $entry, ?array $known = null): ShiftNoticeRoute
    {
        $known ??= $this->ofEvent($entry->getEvent());

        return $known['routes'][$entry->getId()->toRfc4122()] ?? $this->shiftNoticeReach->route($entry);
    }

    /** @return array<string, mixed> */
    private static function failed(?string $reason, ?string $code): array
    {
        return [
            'state' => 'failed',
            'reason' => null !== $reason && Iter\contains(ShiftTextOutcomes::NEVER_HANDED_OVER, $reason) && null === $code ? $reason : SmsFailureReason::fromCode($code)->value,
            'code' => $code,
        ];
    }

    /** @return array<string, mixed> */
    private static function change(ShiftChange $change, Event $event): array
    {
        $at = static fn (?DateTimeImmutable $wall): ?string => null === $wall ? null : ShiftClock::instant($wall, $event)->format(\DATE_ATOM);

        return [
            'kind' => $change->kind->value,
            'start' => $at($change->start),
            'end' => $at($change->end),
            'oldStart' => $at($change->oldStart),
            'oldEnd' => $at($change->oldEnd),
            'new' => $change->new,
            'old' => $change->old,
            'count' => $change->count,
            'on' => $at($change->on),
            'dated' => $change->dated,
        ];
    }

    private static function instant(string $stored): DateTimeImmutable
    {
        return new DateTimeImmutable($stored, new DateTimeZone('UTC'));
    }
}
