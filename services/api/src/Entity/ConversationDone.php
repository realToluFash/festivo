<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A conversation a member marked done without answering it (sc-3976); Mark as waiting deletes it. A guest's or a sender's comes back to Needs you when they write after it. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'conversation_dones')]
#[ORM\UniqueConstraint(name: 'uniq_conversation_done', columns: ['event_id', 'conversation'])]
class ConversationDone
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    /** The conversation's key: `guest:{id}`, `sender:{address}` or `message:{id}`. */
    #[ORM\Column(type: Types::STRING, length: 340)]
    private string $conversation;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $doneBy;

    #[ORM\Column(type: Types::STRING, length: 255)]
    private string $doneByName;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $doneAt;

    public function __construct(Uuid $id, Event $event, string $conversation, User $doneBy, DateTimeImmutable $doneAt)
    {
        $this->id = $id;
        $this->event = $event;
        $this->conversation = $conversation;
        $this->doneBy = $doneBy;
        $this->doneByName = $doneBy->getName();
        $this->doneAt = $doneAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getConversation(): string
    {
        return $this->conversation;
    }

    public function getDoneBy(): ?User
    {
        return $this->doneBy;
    }

    public function getDoneByName(): string
    {
        return $this->doneByName;
    }

    public function getDoneAt(): DateTimeImmutable
    {
        return $this->doneAt;
    }
}
