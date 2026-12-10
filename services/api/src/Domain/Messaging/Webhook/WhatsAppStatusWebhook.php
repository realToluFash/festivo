<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Webhook;

use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Messaging\GuestMessages\GuestMessagesChanged;
use App\Domain\Messaging\WhatsApp\WhatsAppMeteredUse;
use App\Domain\Messaging\WhatsApp\WhatsAppNoticeTemplate;
use App\Enum\MailProviderReport;
use App\Enum\NotificationChannel;
use App\Enum\WhatsAppCategory;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** One status from Meta on one WhatsApp message to a guest (sc-110578): sent, delivered, read or failed. The first that names what Meta billed settles its credits at that category; a failed one gives them back. */
final readonly class WhatsAppStatusWebhook
{
    public function __construct(
        private Connection $connection,
        private UsageMeter $usageMeter,
        private WhatsAppNoticeTemplate $whatsAppNoticeTemplate,
        private GuestMessagesChanged $guestMessagesChanged,
        private ClockInterface $clock,
    ) {
    }

    /** @param ?string $billed the pricing category Meta's status carries, once it bills the message */
    public function receive(string $messageId, string $status, ?string $billed, ?string $errorCode): void
    {
        $delivery = '' === $messageId ? false : $this->connection->fetchAssociative(
            'SELECT id, address, provider_report, usage_reservation_id FROM notification_deliveries WHERE provider_message_id = :id AND channel = :whatsapp',
            ['id' => $messageId, 'whatsapp' => NotificationChannel::WhatsApp->value],
        );

        if (false === $delivery) {
            return;
        }

        $id = Type\string()->coerce($delivery['id']);
        $failed = 'failed' === $status;
        $this->charge($id, Type\nullable(Type\string())->coerce($delivery['usage_reservation_id']), Type\nullable(Type\string())->coerce($delivery['address']), $failed, $billed);

        $said = match ($status) {
            'delivered' => MailProviderReport::Delivered,
            'read' => MailProviderReport::Read,
            'failed' => MailProviderReport::Bounced,
            default => null,
        };
        $was = Type\nullable(Type\string())->coerce($delivery['provider_report']);

        if (null === $said || !$said->outranks(null === $was ? null : MailProviderReport::from($was))) {
            return;
        }

        $this->connection->executeStatement(
            'UPDATE notification_deliveries SET provider_report = :report, provider_code = :code, provider_reported_at = :now WHERE id = :id',
            ['report' => $said->value, 'code' => $failed ? $errorCode : null, 'now' => $this->clock->now(), 'id' => $id],
            ['now' => Types::DATETIME_IMMUTABLE],
        );
        $this->guestMessagesChanged->afterDelivery($id);
    }

    private function charge(string $deliveryId, ?string $reservation, ?string $number, bool $failed, ?string $billed): void
    {
        if (null === $reservation || (!$failed && null === $billed)) {
            return;
        }

        $taken = $this->connection->executeStatement(
            'UPDATE notification_deliveries SET usage_reservation_id = NULL WHERE id = :id AND usage_reservation_id = :reservation',
            ['id' => $deliveryId, 'reservation' => $reservation],
        );

        if (1 !== $taken) {
            return;
        }

        $use = $failed ? null : WhatsAppMeteredUse::of($number, WhatsAppCategory::tryFrom($billed) ?? $this->whatsAppNoticeTemplate->category);

        if (null === $use) {
            $this->usageMeter->release(Uuid::fromString($reservation));

            return;
        }

        $this->usageMeter->settle(Uuid::fromString($reservation), $deliveryId, $use);
    }
}
