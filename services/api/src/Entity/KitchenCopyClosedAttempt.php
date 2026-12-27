<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** A press of Give final numbers… Soirely told its host saved no copy (sc-209019), so the same request arriving later is refused. Written through KitchenCopyAttempts. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'kitchen_copy_closed_attempts')]
class KitchenCopyClosedAttempt
{
    #[ORM\Id]
    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\Id]
    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $recordedBy;

    #[ORM\Id]
    #[ORM\Column(type: Types::STRING, length: KitchenCopy::IDEMPOTENCY_KEY_MAXIMUM)]
    private string $idempotencyKey;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $closedAt;

    public function __construct(Event $event, User $recordedBy, string $idempotencyKey, DateTimeImmutable $closedAt)
    {
        $this->event = $event;
        $this->recordedBy = $recordedBy;
        $this->idempotencyKey = $idempotencyKey;
        $this->closedAt = $closedAt;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getRecordedBy(): User
    {
        return $this->recordedBy;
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
