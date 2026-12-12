<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link\Text;

use App\Entity\Event;
use App\Entity\StaffMember;
use App\Enum\DeliveryNotSentReason;
use App\Enum\EventPhase;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationHold;
use App\Enum\StaffLinkTextState;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** What a row says about the person's last text (sc-77904), under the Link column, or under the briefing for a `briefing` text (sc-95657): Sending text… until Twilio reports it sent, held for credits, waiting until 09:00 their time, or not delivered and when, with the `reason` of one never handed to Twilio for want of a price (sc-148721); once the event is Finished a held or waiting briefing text says nothing, since it will never go. `sentAt` is when a text Twilio reported sent moved their Link status, so that Link sent reads Sent by rather than Marked as sent by, whatever texts went after it. */
final readonly class StaffLinkTextStates
{
    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    /** @return array<string, array{text: ?array{state: 'sending'|'held'|'waits', until: ?string, briefing: bool}, notDeliveredAt: ?DateTimeImmutable, reason: ?string, sentAt: ?DateTimeImmutable}> by the entry's id */
    public function ofEvent(Event $event): array
    {
        $latest = $this->latest('m.event_id = :scope', ['scope' => $event->getId()->toRfc4122()], [], $event->getTimeZone());
        if (EventPhase::Finished !== EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $this->clock->now())) {
            return $latest;
        }

        return Dict\map($latest, static fn (array $one): array => null !== $one['text'] && $one['text']['briefing'] && 'sending' !== $one['text']['state'] ? [...$one, 'text' => null] : $one);
    }

    public function pending(StaffMember $entry): bool
    {
        return null !== ($this->latest('t.staff_member_id = :scope', ['scope' => $entry->getId()->toRfc4122()], [], $entry->getEvent()->getTimeZone())[$entry->getId()->toRfc4122()]['text'] ?? null);
    }

    /**
     * @param list<StaffMember> $staff
     *
     * @return array<string, true> those of them with a text sending or waiting, by id
     */
    public function pendingAmong(array $staff): array
    {
        if ([] === $staff) {
            return [];
        }

        $latest = $this->latest('t.staff_member_id IN (:scope)', ['scope' => Vec\map($staff, static fn (StaffMember $entry): string => $entry->getId()->toRfc4122())], ['scope' => ArrayParameterType::STRING], $staff[0]->getEvent()->getTimeZone());

        return Dict\map(Dict\filter($latest, static fn (array $one): bool => null !== $one['text']), static fn (): bool => true);
    }

    /**
     * @param array<string, mixed>              $parameters
     * @param array<string, ArrayParameterType> $types
     *
     * @return array<string, array{text: ?array{state: 'sending'|'held'|'waits', until: ?string, briefing: bool}, notDeliveredAt: ?DateTimeImmutable, reason: ?string, sentAt: ?DateTimeImmutable}>
     */
    private function latest(string $where, array $parameters, array $types, string $eventZone): array
    {
        $rows = Type\vec(Type\shape([
            'staff_member_id' => Type\string(),
            'state' => Type\string(),
            'briefing' => Type\bool(),
            'settled_at' => Type\nullable(Type\string()),
            'status' => Type\nullable(Type\string()),
            'held' => Type\nullable(Type\string()),
            'next_attempt_at' => Type\nullable(Type\string()),
            'address' => Type\nullable(Type\string()),
            'not_sent_reason' => Type\nullable(Type\string()),
            'sent_at' => Type\nullable(Type\string()),
        ]))->coerce($this->connection->fetchAllAssociative(
            <<<SQL
                SELECT DISTINCT ON (t.staff_member_id) t.staff_member_id, t.state, t.briefing, t.settled_at, d.status, d.held, d.next_attempt_at, d.address, d.not_sent_reason,
                    (SELECT MAX(s.settled_at) FROM staff_link_texts s WHERE s.staff_member_id = t.staff_member_id AND s.state = :sent AND s.settled_at = m.link_at) AS sent_at
                FROM staff_link_texts t
                JOIN staff_members m ON m.id = t.staff_member_id
                LEFT JOIN notification_deliveries d ON d.type = :type AND d.source_id = t.id::text
                WHERE {$where}
                ORDER BY t.staff_member_id, t.queued_at DESC, t.id DESC
                SQL,
            [...$parameters, 'type' => StaffLinkTextNotice::NAME, 'sent' => StaffLinkTextState::Sent->value],
            $types,
        ));
        $now = $this->clock->now();

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => [$row['staff_member_id'], [
            'text' => StaffLinkTextState::Queued->value === $row['state'] ? [...self::pendingOf($row['status'], $row['held'], $row['next_attempt_at'], $row['address'], $now, $eventZone), 'briefing' => $row['briefing']] : null,
            'notDeliveredAt' => StaffLinkTextState::NotDelivered->value === $row['state'] && null !== $row['settled_at'] ? new DateTimeImmutable($row['settled_at']) : null,
            'reason' => Iter\contains([DeliveryNotSentReason::NoCountryPrice->value, DeliveryNotSentReason::NoReasonGiven->value], $row['not_sent_reason']) ? $row['not_sent_reason'] : null,
            'sentAt' => null === $row['sent_at'] ? null : new DateTimeImmutable($row['sent_at']),
        ]]));
    }

    /** @return array{state: 'sending'|'held'|'waits', until: ?string} */
    private static function pendingOf(?string $status, ?string $held, ?string $nextAttemptAt, ?string $address, DateTimeImmutable $now, string $eventZone): array
    {
        $next = null === $nextAttemptAt ? null : new DateTimeImmutable($nextAttemptAt);

        return match (true) {
            NotificationDeliveryStatus::Pending->value !== $status => ['state' => 'sending', 'until' => null],
            NotificationHold::Credits->value === $held => ['state' => 'held', 'until' => null],
            null !== $next && $next > $now => ['state' => 'waits', 'until' => StaffTextNight::theirTime($next, $address ?? '', $eventZone)],
            default => ['state' => 'sending', 'until' => null],
        };
    }
}
