<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue\Texts;

use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Entity\CueText;
use App\Entity\CueTextNumber;
use App\Entity\ScheduleItem;
use App\Enum\GuestChannel;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationPriority;
use App\Enum\ScheduledNotificationStatus;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Json;
use Symfony\Component\Uid\Uuid;

/** A due text before a cue handed to the outbox (sc-104) at once, with the hold it was set aside under: the worker sends it on that hold, and its channel's report settles it (sc-3946, sc-110578). The number goes on the delivery alone, never in the audience. */
final readonly class CueTextQueue
{
    public function __construct(
        private Connection $connection,
        private UsageMeter $usageMeter,
    ) {
    }

    /** False when another run has already sent it: the text is claimed and its delivery queued in one transaction, so it goes once. Its hold's 24 hours start now (sc-127811). */
    public function queue(CueText $text, CueTextNumber $number, ScheduleItem $item, string $name, DateTimeImmutable $startsAt, DateTimeImmutable $now): bool
    {
        return $this->connection->transactional(function () use ($text, $number, $item, $name, $startsAt, $now): bool {
            $claimed = $this->connection->executeStatement(
                'UPDATE cue_texts SET sent = true, settled_at = :now, hold = NULL, said_starts_at = :said WHERE id = :id AND settled_at IS NULL AND hold IS NOT NULL',
                ['now' => $now, 'said' => $startsAt, 'id' => $text->getId()->toRfc4122()],
                ['now' => Types::DATETIME_IMMUTABLE, 'said' => Types::DATETIME_IMMUTABLE],
            );

            if (1 !== $claimed) {
                return false;
            }

            $hold = $text->getHold();

            if (null !== $hold) {
                $this->usageMeter->fallsDue($hold);
            }

            $this->insert($text, $number, $item, $name, $startsAt, $now);

            return true;
        });
    }

    private function insert(CueText $text, CueTextNumber $number, ScheduleItem $item, string $name, DateTimeImmutable $startsAt, DateTimeImmutable $now): void
    {
        $hold = $text->getHold();
        $event = $item->getEvent();
        $id = Uuid::v7();
        $sourceId = $text->getId()->toRfc4122();
        $times = ['due_at' => Types::DATETIME_IMMUTABLE, 'created_at' => Types::DATETIME_IMMUTABLE, 'finished_at' => Types::DATETIME_IMMUTABLE, 'next_attempt_at' => Types::DATETIME_IMMUTABLE];

        $this->connection->insert('scheduled_notifications', [
            'id' => $id->toRfc4122(),
            'type' => CueTextNotice::NAME,
            'cancellation_key' => CueTextNotice::NAME . ':' . $sourceId,
            'source_id' => $sourceId,
            'event_id' => $event->getId()->toRfc4122(),
            'organisation_id' => $event->getOrganisation()->getId()->toRfc4122(),
            'trigger' => Json\encode(Trigger::at($now)->toArray()),
            'due_at' => $now,
            'audience' => Json\encode(Audience::person($number->getId(), '', $number->getLocale())->toArray()),
            'payload' => Json\encode([
                'itemId' => $item->getId()->toRfc4122(),
                'linkId' => $number->getLink()->getId()->toRfc4122(),
                'name' => $name,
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
            'type' => CueTextNotice::NAME,
            'source_id' => $sourceId,
            'recipient_kind' => NotificationAudienceKind::Person->value,
            'recipient_id' => $number->getId()->toRfc4122(),
            'channel' => (GuestChannel::WhatsApp === $number->getChannel() ? NotificationChannel::WhatsApp : NotificationChannel::Sms)->value,
            'priority' => NotificationPriority::Urgent->value,
            'status' => NotificationDeliveryStatus::Pending->value,
            'address' => $number->getNumber(),
            'usage_reservation_id' => $hold?->toRfc4122(),
            'due_at' => $now,
            'next_attempt_at' => $now,
            'attempts' => 0,
            'created_at' => $now,
        ], $times);
    }
}
