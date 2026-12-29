<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Webhook;

use App\Domain\Messaging\EmailAddressHash;
use App\Domain\Messaging\EmailSuppressions;
use App\Domain\Messaging\GuestMessages\GuestMessagesChanged;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\Model\MailEvent;
use App\Enum\DeliveryNotSentReason;
use App\Enum\MailEventKind;
use App\Enum\MailProviderReport;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Type;
use Psr\Clock\ClockInterface;

/** One provider report on one email Soirely sent (sc-4332). A guest's complaint stops the one organisation (sc-3942), a hard bounce every one. */
final readonly class MailWebhook
{
    public function __construct(
        private Connection $connection,
        private EmailSuppressions $emailSuppressions,
        private GuestSuppressions $guestSuppressions,
        private GuestMessagesChanged $guestMessagesChanged,
        private ClockInterface $clock,
    ) {
    }

    /** The same report again changes nothing. */
    public function receive(MailEvent $event): void
    {
        $changed = $this->connection->transactional(fn (): bool => $this->apply($event));

        if ($changed) {
            $this->guestMessagesChanged->afterDelivery($event->deliveryId);
        }
    }

    private function apply(MailEvent $event): bool
    {
        $row = $this->connection->fetchAssociative(
            <<<'SQL'
                SELECT d.provider_report, d.recipient_kind, d.recipient_id, d.address, e.organisation_id
                FROM notification_deliveries d
                LEFT JOIN events e ON e.id = d.event_id
                WHERE d.id = :id AND d.channel = :email
                FOR UPDATE OF d
                SQL,
            ['id' => $event->deliveryId, 'email' => NotificationChannel::Email->value],
        );

        if (false === $row) {
            return false;
        }

        $delivery = Type\shape([
            'provider_report' => Type\nullable(Type\string()),
            'recipient_kind' => Type\string(),
            'recipient_id' => Type\string(),
            'address' => Type\nullable(Type\string()),
            'organisation_id' => Type\nullable(Type\string()),
        ])->coerce($row);
        $toGuest = NotificationAudienceKind::Guest->value === $delivery['recipient_kind'];

        if (($toGuest && $event->organisationId !== $delivery['organisation_id'])
            || (null !== $delivery['address'] && EmailAddressHash::normalised($delivery['address']) !== EmailAddressHash::normalised($event->address))) {
            return false;
        }

        if (MailEventKind::Blocked === $event->kind) {
            return $this->blocked($event->deliveryId);
        }

        $said = match ($event->kind) {
            MailEventKind::Delivered => MailProviderReport::Delivered,
            MailEventKind::HardBounce => MailProviderReport::Bounced,
            MailEventKind::Complaint => MailProviderReport::Complained,
            MailEventKind::SoftBounce => $this->softBounced($event) ? MailProviderReport::Bounced : null,
        };
        $was = $delivery['provider_report'];

        if (null === $said || !$said->outranks(null === $was ? null : MailProviderReport::from($was))) {
            return false;
        }

        $this->connection->executeStatement(
            'UPDATE notification_deliveries SET provider_report = :report, provider_code = :code, provider_reported_at = :now WHERE id = :id',
            ['report' => $said->value, 'code' => $event->code, 'now' => $this->clock->now(), 'id' => $event->deliveryId],
            ['now' => Types::DATETIME_IMMUTABLE],
        );

        match (true) {
            MailProviderReport::Delivered === $said => $this->emailSuppressions->delivered($event->address),
            MailProviderReport::Complained === $said && $toGuest => $this->guestSuppressions->keepComplaint($event->deliveryId),
            default => $this->emailSuppressions->suppress($event->address, $said),
        };

        if (MailProviderReport::Bounced === $said && $toGuest) {
            $this->connection->executeStatement(
                'UPDATE guests SET email_bouncing_at = :now WHERE id = :guest AND LOWER(email) = LOWER(:address)',
                ['now' => $this->clock->now(), 'guest' => $delivery['recipient_id'], 'address' => $event->address],
                ['now' => Types::DATETIME_IMMUTABLE],
            );
        }

        return true;
    }

    /** @return bool whether it is the address's third in a row, which counts as a hard bounce (sc-3969) */
    private function softBounced(MailEvent $event): bool
    {
        $first = $this->connection->executeStatement(
            'UPDATE notification_deliveries SET soft_bounced_at = :now WHERE id = :id AND soft_bounced_at IS NULL AND provider_report IS NULL',
            ['now' => $this->clock->now(), 'id' => $event->deliveryId],
            ['now' => Types::DATETIME_IMMUTABLE],
        );

        return $first > 0 && $this->emailSuppressions->softBounced($event->address);
    }

    private function blocked(string $deliveryId): bool
    {
        return $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries
                SET status = :failed, not_sent_reason = :blocked
                WHERE id = :id AND provider_report IS NULL AND not_sent_reason IS DISTINCT FROM :blocked
                SQL,
            [
                'failed' => NotificationDeliveryStatus::Failed->value,
                'blocked' => DeliveryNotSentReason::ProviderBlocked->value,
                'id' => $deliveryId,
            ],
        ) > 0;
    }
}
