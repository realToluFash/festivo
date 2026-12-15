<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A guest the hosts marked as told about a message (sc-3966): reached for that message, attributed to whoever marked it; Undo deletes it. */
#[ORM\Entity]
#[ORM\Table(name: 'guest_message_tolds')]
#[ORM\UniqueConstraint(name: 'uniq_guest_message_told', columns: ['message_id', 'guest_id'])]
#[ORM\UniqueConstraint(name: 'uniq_before_told', columns: ['before_event_id', 'guest_id'])]
class GuestMessageTold
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: GuestMessage::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?GuestMessage $message;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?Event $beforeEvent = null;

    #[ORM\ManyToOne(targetEntity: Guest::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Guest $guest;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $markedBy;

    #[ORM\Column(type: Types::STRING, length: 255)]
    private string $markedByName;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $markedAt;

    public function __construct(Uuid $id, GuestMessage|Event $message, Guest $guest, User $markedBy, DateTimeImmutable $markedAt)
    {
        $this->id = $id;
        $this->message = $message instanceof GuestMessage ? $message : null;
        $this->beforeEvent = $message instanceof Event ? $message : null;
        $this->guest = $guest;
        $this->markedBy = $markedBy;
        $this->markedByName = $markedBy->getName();
        $this->markedAt = $markedAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getMessage(): ?GuestMessage
    {
        return $this->message;
    }

    public function getBeforeEvent(): ?Event
    {
        return $this->beforeEvent;
    }

    public function getGuest(): Guest
    {
        return $this->guest;
    }

    public function getMarkedBy(): ?User
    {
        return $this->markedBy;
    }

    public function getMarkedByName(): string
    {
        return $this->markedByName;
    }

    public function getMarkedAt(): DateTimeImmutable
    {
        return $this->markedAt;
    }
}
