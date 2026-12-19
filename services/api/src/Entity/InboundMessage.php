<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use SensitiveParameter;
use Symfony\Component\Uid\Uuid;

/** What a guest, or a sender no guest matches, wrote to an event's hosts (sc-3976). Its words are kept as written; only its guest changes, when a member matches its sender. */
#[ORM\Entity]
#[ORM\Table(name: 'inbound_messages')]
#[ORM\Index(name: 'idx_inbound_message_event', columns: ['event_id', 'received_at'])]
#[ORM\Index(name: 'idx_inbound_message_guest', columns: ['guest_id', 'received_at'])]
#[ORM\UniqueConstraint(name: 'uniq_inbound_message_provider', columns: ['provider_id'])]
class InboundMessage
{
    public const int BODY_MAXIMUM = 20000;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    /** Null while its sender matches no guest of the event: Not matched. */
    #[ORM\ManyToOne(targetEntity: Guest::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Guest $guest;

    #[ORM\Column(type: Types::STRING, length: 10, enumType: InboundChannel::class)]
    private InboundChannel $channel;

    #[ORM\Column(type: Types::STRING, length: 10, enumType: InboundKind::class)]
    private InboundKind $kind;

    /** The address or number it came from, normalised as the guest's own are. */
    #[ORM\Column(type: Types::STRING, length: 320)]
    private string $sender;

    #[ORM\Column(type: Types::TEXT)]
    private string $body;

    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $attachmentsDropped;

    /** How many of the event's guests held the sender when it landed: two or more says the conversation was matched by a shared address or number. */
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $sharedBy;

    /** The provider's own id, so a retried webhook stores it once. */
    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $providerId;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $receivedAt;

    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $pageTokenHash;

    public function __construct(Uuid $id, Event $event, ?Guest $guest, InboundChannel $channel, InboundKind $kind, string $sender, string $body, int $attachmentsDropped, int $sharedBy, ?string $providerId, DateTimeImmutable $receivedAt, #[SensitiveParameter] ?string $pageTokenHash = null)
    {
        $this->id = $id;
        $this->event = $event;
        $this->guest = $guest;
        $this->channel = $channel;
        $this->kind = $kind;
        $this->sender = $sender;
        $this->body = $body;
        $this->attachmentsDropped = $attachmentsDropped;
        $this->sharedBy = $sharedBy;
        $this->providerId = $providerId;
        $this->receivedAt = $receivedAt;
        $this->pageTokenHash = $pageTokenHash;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getGuest(): ?Guest
    {
        return $this->guest;
    }

    public function setGuest(?Guest $guest): void
    {
        $this->guest = $guest;
    }

    public function getChannel(): InboundChannel
    {
        return $this->channel;
    }

    public function getKind(): InboundKind
    {
        return $this->kind;
    }

    public function getSender(): string
    {
        return $this->sender;
    }

    public function getBody(): string
    {
        return $this->body;
    }

    public function getAttachmentsDropped(): int
    {
        return $this->attachmentsDropped;
    }

    public function getSharedBy(): int
    {
        return $this->sharedBy;
    }

    public function getProviderId(): ?string
    {
        return $this->providerId;
    }

    public function getReceivedAt(): DateTimeImmutable
    {
        return $this->receivedAt;
    }
}
