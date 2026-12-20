<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\WhatsApp\WhatsAppTapNotice;
use App\Enum\RealtimeTopic;
use App\Realtime\RealtimePublisher;
use Doctrine\DBAL\Connection;
use Psl\Type;

/** Tells an event's Messages to ask again (sc-3942) when a message goes or one of its deliveries changes; the signal carries nothing, so no address reaches a member without guests.manage. */
final readonly class GuestMessagesChanged
{
    public function __construct(
        private Connection $connection,
        private RealtimePublisher $realtimePublisher,
    ) {
    }

    public function onEvent(string $eventId): void
    {
        $this->realtimePublisher->publish(RealtimeTopic::EventMessages, $eventId, []);
    }

    /** The worker's finish, which already holds the delivery's type: a delivery of any other notification changes nothing here. */
    public function afterFinished(string $type, ?string $eventId): void
    {
        if ((GuestMessageNotice::NAME === $type || WhatsAppTapNotice::NAME === $type) && null !== $eventId) {
            $this->onEvent($eventId);
        }
    }

    /** A delivery of any other notification changes nothing here. */
    public function afterDelivery(string $deliveryId): void
    {
        $eventId = $this->connection->fetchOne(
            'SELECT event_id FROM notification_deliveries WHERE id = :id AND type IN (:notice, :tap)',
            ['id' => $deliveryId, 'notice' => GuestMessageNotice::NAME, 'tap' => WhatsAppTapNotice::NAME],
        );

        if (\is_string($eventId)) {
            $this->onEvent(Type\string()->coerce($eventId));
        }
    }
}
