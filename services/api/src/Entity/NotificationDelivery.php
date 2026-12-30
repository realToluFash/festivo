<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\DeliveryNotSentReason;
use App\Enum\MailProviderReport;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationHold;
use App\Enum\NotificationPriority;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** The outbox and the log (sc-104): one person, one channel, one send. The unique key is epic 36's idempotency key. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'notification_deliveries')]
#[ORM\UniqueConstraint(name: 'uniq_notification_delivery_idempotency', columns: ['type', 'source_id', 'recipient_kind', 'recipient_id', 'channel', 'round'])]
#[ORM\Index(name: 'idx_notification_delivery_next', columns: ['priority', 'next_attempt_at'], options: ['where' => "((status)::text = 'pending'::text)"])]
#[ORM\Index(name: 'idx_notification_delivery_oldest', columns: ['next_attempt_at'], options: ['where' => "((status)::text = 'pending'::text)"])]
#[ORM\Index(name: 'idx_notification_delivery_claimed', columns: ['claimed_at'])]
#[ORM\Index(name: 'idx_notification_delivery_finished', columns: ['finished_at'])]
#[ORM\Index(name: 'idx_notification_delivery_scheduled', columns: ['scheduled_notification_id'])]
#[ORM\Index(name: 'idx_notification_delivery_event', columns: ['event_id'])]
#[ORM\UniqueConstraint(name: 'uniq_delivery_whatsapp_no', columns: ['whatsapp_no_reference'])]
#[ORM\UniqueConstraint(name: 'uniq_delivery_whatsapp_maybe', columns: ['whatsapp_maybe_reference'])]
class NotificationDelivery
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: ScheduledNotification::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ScheduledNotification $scheduledNotification;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?Event $event = null;

    #[ORM\Column(type: Types::STRING, length: 80)]
    private string $type;

    #[ORM\Column(type: Types::STRING, length: 255)]
    private string $sourceId;

    #[ORM\Column(type: Types::STRING, length: 10, enumType: NotificationAudienceKind::class)]
    private NotificationAudienceKind $recipientKind;

    #[ORM\Column(type: 'uuid')]
    private Uuid $recipientId;

    #[ORM\Column(type: Types::STRING, length: 10, enumType: NotificationChannel::class)]
    private NotificationChannel $channel;

    #[ORM\Column(type: Types::SMALLINT, enumType: NotificationPriority::class)]
    private NotificationPriority $priority;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $collapseKey = null;

    #[ORM\Column(type: Types::STRING, length: 20, enumType: NotificationDeliveryStatus::class)]
    private NotificationDeliveryStatus $status = NotificationDeliveryStatus::Pending;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $dueAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $nextAttemptAt;

    // @mago-expect analysis:unused-property The credit release and worker queries own this field.
    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $creditReleaseSlotId = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $sendBy = null;

    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $attempts = 0;

    /** 0 for a message's first send; each send again to a guest it did not reach takes the next (sc-3966). */
    #[ORM\Column(type: Types::SMALLINT, options: ['default' => 0])]
    private int $round = 0;

    #[ORM\Column(type: Types::STRING, length: 20, nullable: true, enumType: NotificationHold::class)]
    private ?NotificationHold $held = null;

    /** Kept once the hold is over: a sent message names a channel that waited only after one of its notices has gone (sc-203693). */
    // @mago-expect analysis:unused-property The scheduler, the worker and GuestMessageSerialiser own this field through DBAL.
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $waitedForCredits = false;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $claimedAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $claimedUntil = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $finishedAt = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $lastError = null;

    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $collapsedInto = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $providerMessageId = null;

    // @mago-expect analysis:unused-property WhatsAppAnswerButtons owns this field through DBAL.
    #[ORM\Column(name: 'whatsapp_no_reference', type: Types::STRING, length: 32, nullable: true)]
    private ?string $whatsAppNoReference = null;

    // @mago-expect analysis:unused-property WhatsAppAnswerButtons owns this field through DBAL.
    #[ORM\Column(name: 'whatsapp_maybe_reference', type: Types::STRING, length: 32, nullable: true)]
    private ?string $whatsAppMaybeReference = null;

    /** The mail provider's webhook on a sent email (sc-4332): its status stays Sent, as sc-104 counts it. */
    #[ORM\Column(type: Types::STRING, length: 20, nullable: true, enumType: MailProviderReport::class)]
    private ?MailProviderReport $providerReport = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $providerReportedAt = null;

    /** Set by the first soft bounce reported on it, so the same report again counts once (sc-218916). */
    // @mago-expect analysis:unused-property MailWebhook owns this field through DBAL.
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $softBouncedAt = null;

    /** The email address it went to, fixed when it was queued, so a later correction never rewrites where it went (sc-3942). */
    #[ORM\Column(type: Types::STRING, length: 254, nullable: true)]
    private ?string $address = null;

    #[ORM\Column(type: Types::STRING, length: 32, nullable: true, enumType: DeliveryNotSentReason::class)]
    private ?DeliveryNotSentReason $notSentReason = null;

    /** The receiving server's enhanced status code on a bounce (RFC 3463), "5.1.1" say. */
    #[ORM\Column(type: Types::STRING, length: 16, nullable: true)]
    private ?string $providerCode = null;

    /** A WhatsApp message's credits, held from its send until Meta's status says what it billed (sc-110578). */
    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $usageReservationId = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $createdAt;

    public function __construct(
        Uuid $id,
        ScheduledNotification $scheduledNotification,
        NotificationAudienceKind $recipientKind,
        Uuid $recipientId,
        NotificationChannel $channel,
        NotificationPriority $priority,
        DateTimeImmutable $dueAt,
        DateTimeImmutable $createdAt,
    ) {
        $this->id = $id;
        $this->scheduledNotification = $scheduledNotification;
        $this->event = $scheduledNotification->getEvent();
        $this->type = $scheduledNotification->getType();
        $this->sourceId = $scheduledNotification->getSourceId();
        $this->recipientKind = $recipientKind;
        $this->recipientId = $recipientId;
        $this->channel = $channel;
        $this->priority = $priority;
        $this->dueAt = $dueAt;
        $this->nextAttemptAt = $dueAt;
        $this->createdAt = $createdAt;
    }

    public function getAddress(): ?string
    {
        return $this->address;
    }

    public function getNotSentReason(): ?DeliveryNotSentReason
    {
        return $this->notSentReason;
    }

    public function getProviderCode(): ?string
    {
        return $this->providerCode;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getScheduledNotification(): ScheduledNotification
    {
        return $this->scheduledNotification;
    }

    public function getType(): string
    {
        return $this->type;
    }

    public function getRecipientKind(): NotificationAudienceKind
    {
        return $this->recipientKind;
    }

    public function getRecipientId(): Uuid
    {
        return $this->recipientId;
    }

    public function getChannel(): NotificationChannel
    {
        return $this->channel;
    }

    public function getPriority(): NotificationPriority
    {
        return $this->priority;
    }

    public function getStatus(): NotificationDeliveryStatus
    {
        return $this->status;
    }

    public function getAttempts(): int
    {
        return $this->attempts;
    }

    public function getRound(): int
    {
        return $this->round;
    }

    public function getNextAttemptAt(): DateTimeImmutable
    {
        return $this->nextAttemptAt;
    }

    public function getHeld(): ?NotificationHold
    {
        return $this->held;
    }

    public function getLastError(): ?string
    {
        return $this->lastError;
    }

    public function getCollapsedInto(): ?Uuid
    {
        return $this->collapsedInto;
    }

    public function getProviderMessageId(): ?string
    {
        return $this->providerMessageId;
    }

    public function getProviderReport(): ?MailProviderReport
    {
        return $this->providerReport;
    }

    public function getProviderReportedAt(): ?DateTimeImmutable
    {
        return $this->providerReportedAt;
    }

    public function getFinishedAt(): ?DateTimeImmutable
    {
        return $this->finishedAt;
    }

    public function getCollapseKey(): ?string
    {
        return $this->collapseKey;
    }

    public function getSendBy(): ?DateTimeImmutable
    {
        return $this->sendBy;
    }

    public function getClaimedAt(): ?DateTimeImmutable
    {
        return $this->claimedAt;
    }

    public function getClaimedUntil(): ?DateTimeImmutable
    {
        return $this->claimedUntil;
    }

    public function getUsageReservationId(): ?Uuid
    {
        return $this->usageReservationId;
    }
}
