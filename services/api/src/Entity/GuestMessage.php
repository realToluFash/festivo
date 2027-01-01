<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\GuestMessageKind;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A host's message to guests (sc-3942): its words go only to each guest's page, and its deliveries say who was told of it. Written through GuestMessageSender, in the transaction of its deliveries. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'guest_messages')]
#[ORM\Index(name: 'idx_guest_message_event', columns: ['event_id', 'created_at'])]
#[ORM\Index(name: 'idx_guest_message_changed_by', columns: ['changed_by_id'], options: ['where' => '(changed_by_id IS NOT NULL)'])]
#[ORM\UniqueConstraint(name: 'uniq_guest_message_scheduled', columns: ['scheduled_notification_id'])]
#[ORM\UniqueConstraint(name: 'uniq_guest_message_idempotency', columns: ['event_id', 'created_by_id', 'idempotency_key'])]
class GuestMessage
{
    public const int SUBJECT_MAXIMUM = 150;

    public const int BODY_MAXIMUM = 10000;

    public const int IDEMPOTENCY_KEY_MAXIMUM = 100;

    public const string ALL = 'all';

    public const string CHOSEN = 'chosen';

    public const string CONDITIONS = 'conditions';

    /** Fanned out in the request that sent it: the briefing's confirm (sc-3917), and every send before sc-3963. */
    public const string NOW = 'now';

    /** Goes at the end of the ten seconds Send gives to change one's mind (sc-3963). */
    public const string COUNTDOWN = 'countdown';

    /** Goes at a time the host chose (sc-3963). */
    public const string LATER = 'later';

    public const string CANCELLED = 'cancelled';

    public const string EVENT_FINISHED = 'event_finished';

    public const string TOO_LATE = 'too_late';

    public const string NOBODY_MATCHED = 'nobody_matched';

    /** Soirely stopped the organisation's messages while it waited (sc-156159). */
    public const string MESSAGES_STOPPED = 'messages_stopped';

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\Column(type: Types::STRING, length: 10)]
    private string $audience;

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
    private array $chosenGuestIds = [];

    /** @var ?list<array{type: string, groupId?: ?string}> its own copy, never its saved audience's (sc-3957) */
    #[ORM\Column(type: Types::JSON, nullable: true, options: ['jsonb' => true])]
    private ?array $conditions = null;

    #[ORM\Column(type: Types::STRING, length: 600, nullable: true)]
    private ?string $subject;

    #[ORM\Column(type: Types::TEXT)]
    private string $body;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $createdBy;

    #[ORM\Column(type: Types::STRING, length: 255)]
    private string $createdByName;

    #[ORM\ManyToOne(targetEntity: ScheduledNotification::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private ScheduledNotification $scheduledNotification;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $createdAt;

    /** The first message of the conversation this one follows up; null on a conversation's first. */
    #[ORM\ManyToOne(targetEntity: self::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?GuestMessage $follows = null;

    /** @var list<string> what the host ticked, resolved again when it goes */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true, 'default' => '["email"]'])]
    private array $channels = ['email'];

    /** @var list<string> the paid channels a Send without took off what was ticked; their people are told on no other instead (sc-114844) */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true, 'default' => '[]'])]
    private array $droppedChannels = [];

    /** @var array<string, int> credits per segment the check of its Send or Send now showed, by country, which its texts are held at; none on one that goes later (sc-148721) */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true, 'default' => '[]'])]
    private array $checkedRates = [];

    #[ORM\Column(type: Types::STRING, length: 10, options: ['default' => self::NOW])]
    private string $goes = self::NOW;

    /** When Soirely first heard a page show its countdown; its ten seconds run from then, and a Send now again starts without it (sc-134137). */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $countdownShownAt = null;

    /** A Later message's time; the countdown's end lives on its due row. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $goesAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $wentAt = null;

    /** Why it never went: cancelled, event_finished, too_late or nobody_matched; null while it waits and once it has gone. */
    #[ORM\Column(type: Types::STRING, length: 20, nullable: true)]
    private ?string $outcome = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $outcomeAt = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $cancelledBy = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $cancelledByName = null;

    /** @var ?array{firstDay: string, lastDay: string, timeZone: string} the event's days as they were when it went, which its {date} keeps (sc-220073) */
    #[ORM\Column(type: Types::JSON, nullable: true, options: ['jsonb' => true])]
    private ?array $eventDays = null;

    /** @var ?array<string, mixed> the check as it stood when it went (sc-3957) */
    #[ORM\Column(type: Types::JSON, nullable: true, options: ['jsonb' => true])]
    private ?array $wentCheck = null;

    /** @var ?list<string> the guests it went to on their page, told by a channel or not (sc-3966) */
    #[ORM\Column(type: Types::JSON, nullable: true, options: ['jsonb' => true])]
    private ?array $wentTo = null;

    #[ORM\Column(type: Types::INTEGER, options: ['default' => 1])]
    private int $version = 1;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $changedByName = null;

    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $changedById = null;

    /** The sender's Idempotency-Key, so a retried Send answers as the send that reached Soirely. */
    #[ORM\Column(type: Types::STRING, length: self::IDEMPOTENCY_KEY_MAXIMUM, nullable: true)]
    private ?string $idempotencyKey = null;

    /** What the Send asked for, so the same key on a different message is refused rather than answered with the first. */
    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $requestFingerprint = null;

    #[ORM\Column(type: Types::STRING, length: 12, enumType: GuestMessageKind::class, options: ['default' => 'message'])]
    private GuestMessageKind $kind = GuestMessageKind::Message;

    /** An invitation that goes to the guests of its audience already invited too (Send again), rather than leaving them out. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $again = false;

    /** An invitation sent with Also send Reminders to answer by SMS ticked (sc-163997): it turns them on once it goes, and not if it is cancelled first. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $remindersBySms = false;

    /** An invitation sent with Also send Reminders to answer by WhatsApp ticked (sc-181859): it turns them on once it goes, and not if it is cancelled first. */
    #[ORM\Column(name: 'reminders_by_whatsapp', type: Types::BOOLEAN, options: ['default' => false])]
    private bool $remindersByWhatsApp = false;

    /**
     * A change's lines (sc-4330): the event as it now is, and what each guest it went to had been told before.
     *
     * @var ?array<string, mixed>
     */
    #[ORM\Column(type: Types::JSON, nullable: true, options: ['jsonb' => true])]
    private ?array $changeDetails = null;

    /** @var ?array<string, int|null> */
    #[ORM\Column(type: Types::JSON, nullable: true, options: ['jsonb' => true])]
    private ?array $changeAudienceCounts = null;

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    /** @return list<string> */
    public function getChosenGuestIds(): array
    {
        return $this->chosenGuestIds;
    }

    public function getAudience(): string
    {
        return $this->audience;
    }

    /** @return ?list<array{type: string, groupId?: ?string}> */
    public function getConditions(): ?array
    {
        return $this->conditions;
    }

    public function getSubject(): ?string
    {
        return $this->subject;
    }

    public function getBody(): string
    {
        return $this->body;
    }

    public function getCreatedBy(): ?User
    {
        return $this->createdBy;
    }

    public function getCreatedByName(): string
    {
        return $this->createdByName;
    }

    public function getScheduledNotification(): ScheduledNotification
    {
        return $this->scheduledNotification;
    }

    public function getCreatedAt(): DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getFollows(): ?self
    {
        return $this->follows;
    }

    public function getIdempotencyKey(): ?string
    {
        return $this->idempotencyKey;
    }

    public function getRequestFingerprint(): ?string
    {
        return $this->requestFingerprint;
    }

    /** @return list<string> */
    public function getChannels(): array
    {
        return $this->channels;
    }

    /** @return list<string> */
    public function getDroppedChannels(): array
    {
        return $this->droppedChannels;
    }

    /** @return array<string, int> */
    public function getCheckedRates(): array
    {
        return $this->checkedRates;
    }

    public function getGoes(): string
    {
        return $this->goes;
    }

    public function getCountdownShownAt(): ?DateTimeImmutable
    {
        return $this->countdownShownAt;
    }

    public function getGoesAt(): ?DateTimeImmutable
    {
        return $this->goesAt;
    }

    public function getWentAt(): ?DateTimeImmutable
    {
        return $this->wentAt;
    }

    /** @return ?array{firstDay: string, lastDay: string, timeZone: string} */
    public function getEventDays(): ?array
    {
        return $this->eventDays;
    }

    public function getOutcome(): ?string
    {
        return $this->outcome;
    }

    public function getOutcomeAt(): ?DateTimeImmutable
    {
        return $this->outcomeAt;
    }

    public function getCancelledBy(): ?User
    {
        return $this->cancelledBy;
    }

    public function getCancelledByName(): ?string
    {
        return $this->cancelledByName;
    }

    /** @return ?array<string, mixed> */
    public function getWentCheck(): ?array
    {
        return $this->wentCheck;
    }

    /** @return ?list<string> */
    public function getWentTo(): ?array
    {
        return $this->wentTo;
    }

    public function getVersion(): int
    {
        return $this->version;
    }

    public function getChangedById(): ?Uuid
    {
        return $this->changedById;
    }

    public function getChangedByName(): ?string
    {
        return $this->changedByName;
    }

    public function getKind(): GuestMessageKind
    {
        return $this->kind;
    }

    public function isInvitation(): bool
    {
        return GuestMessageKind::Invitation === $this->kind;
    }

    public function isChange(): bool
    {
        return GuestMessageKind::Change === $this->kind;
    }

    /** @return ?array<string, mixed> */
    public function getChangeDetails(): ?array
    {
        return $this->changeDetails;
    }

    /** @return ?array<string, int|null> */
    public function getChangeAudienceCounts(): ?array
    {
        return $this->changeAudienceCounts;
    }

    public function turnsOnReminderTexts(): bool
    {
        return $this->remindersBySms;
    }

    public function turnsOnReminderWhatsApp(): bool
    {
        return $this->remindersByWhatsApp;
    }

    public function isAgain(): bool
    {
        return $this->again;
    }

    /** The conversation's first message, which names it. */
    public function conversation(): self
    {
        return $this->follows ?? $this;
    }
}
