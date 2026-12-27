<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue\Texts;

use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Entity\CueText;
use App\Entity\CueTextNumber;
use App\Entity\ScheduleItem;
use App\Enum\CueCorrection;
use App\Enum\GuestChannel;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationPriority;
use App\Enum\ScheduledNotificationStatus;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Dict;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** A due text before a cue handed to the outbox (sc-104) at once, with the hold it was set aside under: the worker sends it on that hold, and its channel's report settles it (sc-3946, sc-110578). The number goes on the delivery alone, never in the audience; the payload has its keyed hash, by which an account's deletion finds the copy (sc-206806). */
final readonly class CueTextQueue
{
    public function __construct(
        private Connection $connection,
        private UsageMeter $usageMeter,
        private GuestSuppressions $guestSuppressions,
    ) {
    }

    /** False when another run has already sent it: the text is claimed and its delivery queued in one transaction, so it goes once. Its hold's 24 hours start now (sc-127811). */
    public function queue(CueText $text, CueTextNumber $number, ScheduleItem $item, string $name, DateTimeImmutable $startsAt, DateTimeImmutable $now): bool
    {
        return $this->connection->transactional(function () use ($text, $number, $item, $name, $startsAt, $now): bool {
            $claimed = $this->connection->executeStatement(
                'UPDATE cue_texts SET sent = true, settled_at = :now, hold = NULL WHERE id = :id AND settled_at IS NULL AND hold IS NOT NULL',
                ['now' => $now, 'id' => $text->getId()->toRfc4122()],
                ['now' => Types::DATETIME_IMMUTABLE],
            );

            if (1 !== $claimed) {
                return false;
            }

            $hold = $text->getHold();

            if (null !== $hold) {
                $this->usageMeter->fallsDue($hold);
            }

            $this->insert(CueTextNotice::NAME, $text, $hold, $number, $item, $name, $startsAt, $now, null);

            return true;
        });
    }

    /** The one correction (sc-14700), claimed and queued in one transaction so it goes once. With no hold: the outbox takes its credits when it goes, and it is too late once its cue's expected start has passed. One the outbox cancelled as no longer due never went, and makes way for this one. */
    public function correct(CueText $text, CueTextNumber $number, ScheduleItem $item, string $name, DateTimeImmutable $startsAt, DateTimeImmutable $now): bool
    {
        return $this->connection->transactional(function () use ($text, $number, $item, $name, $startsAt, $now): bool {
            $claimed = $this->connection->executeStatement(
                'UPDATE cue_texts SET correction = :queued WHERE id = :id AND correction = :due',
                ['queued' => CueCorrection::Queued->value, 'due' => CueCorrection::Due->value, 'id' => $text->getId()->toRfc4122()],
            );

            if (1 !== $claimed) {
                return false;
            }

            $this->connection->executeStatement(
                'DELETE FROM scheduled_notifications WHERE id IN (SELECT scheduled_notification_id FROM notification_deliveries WHERE type = :type AND source_id = :text AND status = :cancelled)',
                ['type' => CueCorrectionNotice::NAME, 'text' => $text->getId()->toRfc4122(), 'cancelled' => NotificationDeliveryStatus::Cancelled->value],
            );

            $this->insert(CueCorrectionNotice::NAME, $text, null, $number, $item, $name, $startsAt, $now, $startsAt->setTimezone(new DateTimeZone('UTC')));

            return true;
        });
    }

    /** Whether the correction's last delivery was cancelled, as the outbox does with one no longer due when it would go. */
    public function correctionCancelled(CueText $text): bool
    {
        return NotificationDeliveryStatus::Cancelled->value === $this->connection->fetchOne(
            'SELECT status FROM notification_deliveries WHERE type = :type AND source_id = :text ORDER BY created_at DESC, id DESC LIMIT 1',
            ['type' => CueCorrectionNotice::NAME, 'text' => $text->getId()->toRfc4122()],
        );
    }

    /** A queued correction still waiting for credits goes no later than its cue's expected start as it now stands. */
    public function sendBy(CueText $text, DateTimeImmutable $by): void
    {
        $this->connection->executeStatement(
            'UPDATE notification_deliveries SET send_by = :by WHERE type = :type AND source_id = :text AND status = :pending AND send_by IS DISTINCT FROM :by',
            ['by' => $by->setTimezone(new DateTimeZone('UTC')), 'type' => CueCorrectionNotice::NAME, 'text' => $text->getId()->toRfc4122(), 'pending' => NotificationDeliveryStatus::Pending->value],
            ['by' => Types::DATETIME_IMMUTABLE],
        );
    }

    /**
     * The number's texts whose credits a refund or a reversal took, until they go on others or their cue starts (sc-201663): one left too late is still here, as its cue's page says nothing of it.
     *
     * @return array<string, bool> by text id, true once it is queued
     */
    public function waiting(CueTextNumber $number): array
    {
        // Only a queued text whose credits were taken has a time to go by.
        $rows = Type\vec(Type\shape(['id' => Type\string(), 'queued' => Type\bool()]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT t.id, d.id IS NOT NULL AS queued
                FROM cue_texts t
                LEFT JOIN notification_deliveries d ON d.type = :type AND d.source_id = t.id::text
                LEFT JOIN usage_reservations r ON r.id = COALESCE(t.hold, d.usage_reservation_id)
                WHERE t.number_id = :number
                  AND (r.unfunded_at IS NOT NULL OR d.send_by IS NOT NULL)
                  AND (d.id IS NULL OR d.status IN (:unsent))
                SQL,
            [
                'type' => CueTextNotice::NAME,
                'number' => $number->getId()->toRfc4122(),
                'unsent' => [NotificationDeliveryStatus::Pending->value, NotificationDeliveryStatus::TooLate->value],
            ],
            ['unsent' => ArrayParameterType::STRING],
        ));

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => [$row['id'], $row['queued']]));
    }

    /** A queued text still waiting for credits gives its cue's expected start as it now stands, and goes no later. False once the worker has it, or it is over. */
    public function startsAt(CueText $text, DateTimeImmutable $startsAt, DateTimeImmutable $now): bool
    {
        return $this->connection->transactional(function () use ($text, $startsAt, $now): bool {
            $named = ['type' => CueTextNotice::NAME, 'text' => $text->getId()->toRfc4122()];
            $moved = $this->connection->executeStatement(
                'UPDATE notification_deliveries SET send_by = :by WHERE type = :type AND source_id = :text AND status = :pending AND (claimed_until IS NULL OR claimed_until < :now)',
                [...$named, 'by' => $startsAt->setTimezone(new DateTimeZone('UTC')), 'pending' => NotificationDeliveryStatus::Pending->value, 'now' => $now],
                ['by' => Types::DATETIME_IMMUTABLE, 'now' => Types::DATETIME_IMMUTABLE],
            );

            if (0 === $moved) {
                return false;
            }

            $this->connection->executeStatement(
                "UPDATE scheduled_notifications SET payload = jsonb_set(payload, '{startsAt}', to_jsonb(CAST(:startsAt AS text))) WHERE type = :type AND source_id = :text",
                [...$named, 'startsAt' => $startsAt->format(\DATE_ATOM)],
            );

            return true;
        });
    }

    private function insert(string $type, CueText $text, ?Uuid $hold, CueTextNumber $number, ScheduleItem $item, string $name, DateTimeImmutable $startsAt, DateTimeImmutable $now, ?DateTimeImmutable $sendBy): void
    {
        $event = $item->getEvent();
        $id = Uuid::v7();
        $sourceId = $text->getId()->toRfc4122();
        $times = ['due_at' => Types::DATETIME_IMMUTABLE, 'send_by' => Types::DATETIME_IMMUTABLE, 'created_at' => Types::DATETIME_IMMUTABLE, 'finished_at' => Types::DATETIME_IMMUTABLE, 'next_attempt_at' => Types::DATETIME_IMMUTABLE];

        $this->connection->insert('scheduled_notifications', [
            'id' => $id->toRfc4122(),
            'type' => $type,
            'cancellation_key' => $type . ':' . $sourceId,
            'source_id' => $sourceId,
            'event_id' => $event->getId()->toRfc4122(),
            'organisation_id' => $event->getOrganisation()->getId()->toRfc4122(),
            'trigger' => Json\encode(Trigger::at($now)->toArray()),
            'due_at' => $now,
            'send_by' => $sendBy,
            'audience' => Json\encode(Audience::person($number->getId(), '', $number->getLocale())->toArray()),
            'payload' => Json\encode([
                'textId' => $sourceId,
                'itemId' => $item->getId()->toRfc4122(),
                'linkId' => $number->getLink()->getId()->toRfc4122(),
                'name' => $name,
                'numberHash' => $this->guestSuppressions->hashOf($number->getNumber()),
                'startsAt' => $startsAt->format(\DATE_ATOM),
            ]),
            'priority' => NotificationPriority::Urgent->value,
            'status' => ScheduledNotificationStatus::FannedOut->value,
            'created_at' => $now,
            'finished_at' => $now,
        ], $times);

        $this->connection->insert('notification_deliveries', [
            'id' => Uuid::v7()->toRfc4122(),
            'scheduled_notification_id' => $id->toRfc4122(),
            'event_id' => $event->getId()->toRfc4122(),
            'type' => $type,
            'source_id' => $sourceId,
            'recipient_kind' => NotificationAudienceKind::Person->value,
            'recipient_id' => $number->getId()->toRfc4122(),
            'channel' => (GuestChannel::WhatsApp === $number->getChannel() ? NotificationChannel::WhatsApp : NotificationChannel::Sms)->value,
            'priority' => NotificationPriority::Urgent->value,
            'status' => NotificationDeliveryStatus::Pending->value,
            'address' => $number->getNumber(),
            'usage_reservation_id' => $hold?->toRfc4122(),
            'due_at' => $now,
            'send_by' => $sendBy,
            'next_attempt_at' => $now,
            'attempts' => 0,
            'created_at' => $now,
        ], $times);
    }
}
