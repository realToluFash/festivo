<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** People added to a roster together, by the Idempotency-Key they were sent with, kept 24 hours so a retry adds nobody twice (sc-209812). */
#[ORM\Entity]
#[ORM\Table(name: 'staff_batches')]
#[ORM\UniqueConstraint(name: 'uniq_staff_batch_key', columns: ['event_id', 'added_by_id', 'idempotency_key'])]
#[ORM\Index(name: 'idx_staff_batch_added_at', columns: ['added_at'])]
class StaffBatch
{
    public const int KEY_MAXIMUM = 255;

    public const int KEPT_HOURS = 24;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $addedBy;

    #[ORM\Column(type: Types::STRING, length: self::KEY_MAXIMUM)]
    private string $idempotencyKey;

    /** The request as it was sent, hashed, so the same key with other people is told apart from a retry. */
    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $fingerprint;

    #[ORM\Column(type: Types::INTEGER)]
    private int $added;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $addedAt;

    public function __construct(Event $event, User $addedBy, string $idempotencyKey, string $fingerprint, int $added, DateTimeImmutable $addedAt)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->addedBy = $addedBy;
        $this->idempotencyKey = $idempotencyKey;
        $this->fingerprint = $fingerprint;
        $this->added = $added;
        $this->addedAt = $addedAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getAddedBy(): User
    {
        return $this->addedBy;
    }

    public function getIdempotencyKey(): string
    {
        return $this->idempotencyKey;
    }

    public function getFingerprint(): string
    {
        return $this->fingerprint;
    }

    public function getAdded(): int
    {
        return $this->added;
    }

    public function getAddedAt(): DateTimeImmutable
    {
        return $this->addedAt;
    }
}
