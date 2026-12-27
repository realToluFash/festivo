<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** A send Soirely told its host was never accepted (sc-203546), so the same request arriving later is refused. Written through GuestMessageAttempts. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'guest_message_closed_attempts')]
class GuestMessageClosedAttempt
{
    #[ORM\Id]
    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\Id]
    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $createdBy;

    #[ORM\Id]
    #[ORM\Column(type: Types::STRING, length: GuestMessage::IDEMPOTENCY_KEY_MAXIMUM)]
    private string $idempotencyKey;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $closedAt;

    public function __construct(Event $event, User $createdBy, string $idempotencyKey, DateTimeImmutable $closedAt)
    {
        $this->event = $event;
        $this->createdBy = $createdBy;
        $this->idempotencyKey = $idempotencyKey;
        $this->closedAt = $closedAt;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getCreatedBy(): User
    {
        return $this->createdBy;
    }

    public function getIdempotencyKey(): string
    {
        return $this->idempotencyKey;
    }

    public function getClosedAt(): DateTimeImmutable
    {
        return $this->closedAt;
    }
}
