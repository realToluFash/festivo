<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Webhook;

use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Domain\Messaging\GuestMessages\GuestMessagesChanged;
use App\Domain\Messaging\WhatsApp\WhatsAppMeteredUse;
use App\Domain\Messaging\WhatsApp\WhatsAppNoticeTemplate;
use App\Domain\Messaging\WhatsApp\WhatsAppSubsidy;
use App\Domain\Messaging\WhatsApp\WhatsAppTapNotice;
use App\Enum\MailProviderReport;
use App\Enum\NotificationChannel;
use App\Enum\WhatsAppCategory;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Json;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** One status from Meta on one WhatsApp message to a guest (sc-110578): sent, delivered, read or failed. The first that names what Meta billed settles its credits at that category; a failed one gives them back. An invitation delivered or read makes its guest Invited (sc-45251). */
final readonly class WhatsAppStatusWebhook
{
    public function __construct(
        private Connection $connection,
        private UsageMeter $usageMeter,
        private WhatsAppNoticeTemplate $whatsAppNoticeTemplate,
        private WhatsAppSubsidy $whatsAppSubsidy,
        private GuestMessagesChanged $guestMessagesChanged,
        private GuestMessageNotice $guestMessageNotice,
        private ClockInterface $clock,
    ) {
    }

    /** @param ?string $billed the pricing category Meta's status carries, once it bills the message */
    public function receive(string $messageId, string $status, ?string $billed, ?string $errorCode, bool $billable = true): void
    {
        $delivery = '' === $messageId ? false : $this->connection->fetchAssociative(
            'SELECT id, type, address, provider_report, usage_reservation_id FROM notification_deliveries WHERE provider_message_id = :id AND channel = :whatsapp',
            ['id' => $messageId, 'whatsapp' => NotificationChannel::WhatsApp->value],
        );

        if (false === $delivery) {
            return;
        }

        $id = Type\string()->coerce($delivery['id']);
        $failed = 'failed' === $status;
        $tap = WhatsAppTapNotice::NAME === $delivery['type'];
        $category = match (true) {
            !$tap => $billed,
            'delivered' === $status, 'read' === $status => WhatsAppCategory::Utility->value,
            default => null,
        };
        $this->charge($id, Type\nullable(Type\string())->coerce($delivery['usage_reservation_id']), Type\nullable(Type\string())->coerce($delivery['address']), $failed, $category);

        if ($tap) {
            $this->whatsAppSubsidy->report(
                $id,
                $failed,
                (null === $billed ? null : WhatsAppCategory::tryFrom($billed))
                    ?? (null === $category ? null : WhatsAppCategory::Service),
                $billable,
            );
        }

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

        if (MailProviderReport::Bounced !== $said) {
            $this->invited($id);
        }
    }

    /** An invitation delivered or read by WhatsApp makes its guest Invited, as a sent email or text does (sc-45251). */
    private function invited(string $deliveryId): void
    {
        $row = $this->connection->fetchAssociative(
            'SELECT d.recipient_id, s.payload FROM notification_deliveries d JOIN scheduled_notifications s ON s.id = d.scheduled_notification_id WHERE d.id = :id AND d.type = :type',
            ['id' => $deliveryId, 'type' => GuestMessageNotice::NAME],
        );
        $recipient = false === $row ? null : Type\nullable(Type\string())->coerce($row['recipient_id']);

        if (false === $row || null === $recipient) {
            return;
        }

        $this->guestMessageNotice->invited(Json\typed(Type\string()->coerce($row['payload']), Type\dict(Type\string(), Type\mixed())), Uuid::fromString($recipient));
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
