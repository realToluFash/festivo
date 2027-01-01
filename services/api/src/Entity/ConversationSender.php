<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A sender a member matched to a guest of one event (sc-3976): their later messages to it land on that guest. The guest's own contact details never change for it. */
#[ORM\Entity]
#[ORM\Table(name: 'conversation_senders')]
#[ORM\UniqueConstraint(name: 'uniq_conversation_sender', columns: ['event_id', 'sender'])]
class ConversationSender
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\Column(type: Types::STRING, length: 320)]
    private string $sender;

    #[ORM\ManyToOne(targetEntity: Guest::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Guest $guest;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $matchedBy;

    #[ORM\Column(type: Types::STRING, length: 255)]
    private string $matchedByName;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $matchedAt;

    public function __construct(Uuid $id, Event $event, string $sender, Guest $guest, User $matchedBy, DateTimeImmutable $matchedAt)
    {
        $this->id = $id;
        $this->event = $event;
        $this->sender = $sender;
        $this->guest = $guest;
        $this->matchedBy = $matchedBy;
        $this->matchedByName = $matchedBy->getName();
        $this->matchedAt = $matchedAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getSender(): string
    {
        return $this->sender;
    }

    public function getGuest(): Guest
    {
        return $this->guest;
    }

    public function setGuest(Guest $guest): void
    {
        $this->guest = $guest;
    }

    public function getMatchedBy(): ?User
    {
        return $this->matchedBy;
    }

    public function setMatchedBy(User $matchedBy): void
    {
        $this->matchedBy = $matchedBy;
        $this->matchedByName = $matchedBy->getName();
    }

    public function getMatchedByName(): string
    {
        return $this->matchedByName;
    }

    public function getMatchedAt(): DateTimeImmutable
    {
        return $this->matchedAt;
    }

    public function setMatchedAt(DateTimeImmutable $matchedAt): void
    {
        $this->matchedAt = $matchedAt;
    }
}
