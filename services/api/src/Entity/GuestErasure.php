<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** One erasure on a guest's request (sc-30193), or one guest data run, which nobody asks (sc-30194): the covered guests' ids, fixed when its question was confirmed, and whether every one of them is erased yet. No name or contact detail. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'guest_erasures')]
#[ORM\Index(name: 'idx_guest_erasure_organisation', columns: ['organisation_id'])]
#[ORM\Index(name: 'idx_guest_erasure_asked_by', columns: ['asked_by_id'])]
#[ORM\Index(name: 'idx_guest_erasure_unfinished', columns: ['asked_at'], options: ['where' => '(finished_at IS NULL)'])]
class GuestErasure
{
    use Timestampable;

    /** An erasure still unfinished this long after it was confirmed alerts ops. */
    public const string ALERT_AFTER = 'PT24H';

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $askedBy;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $askedAt;

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
    private array $guestIds;

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
    private array $eventIds;

    /** A guest data run's, which takes every guest of its events; one on request takes only who it covers. A null asker does not tell them apart, since a removed account leaves one too. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $wholeEvents;

    #[ORM\Column(type: Types::SMALLINT, options: ['default' => 0])]
    private int $attempts = 0;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $finishedAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $alertedAt = null;

    /**
     * @param list<string> $guestIds
     * @param list<string> $eventIds
     */
    public function __construct(Organisation $organisation, ?User $askedBy, DateTimeImmutable $askedAt, array $guestIds, array $eventIds, bool $wholeEvents = false)
    {
        $this->id = Uuid::v7();
        $this->organisation = $organisation;
        $this->askedBy = $askedBy;
        $this->askedAt = $askedAt;
        $this->guestIds = $guestIds;
        $this->eventIds = $eventIds;
        $this->wholeEvents = $wholeEvents;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getAskedAt(): DateTimeImmutable
    {
        return $this->askedAt;
    }

    /** @return list<string> */
    public function getGuestIds(): array
    {
        return $this->guestIds;
    }

    /** @return list<string> */
    public function getEventIds(): array
    {
        return $this->eventIds;
    }

    public function isWholeEvents(): bool
    {
        return $this->wholeEvents;
    }

    public function getAttempts(): int
    {
        return $this->attempts;
    }

    public function isFinished(): bool
    {
        return null !== $this->finishedAt;
    }

    public function attempting(): void
    {
        ++$this->attempts;
    }

    public function finish(DateTimeImmutable $at): void
    {
        $this->finishedAt = $at;
    }

    public function isAlerted(): bool
    {
        return null !== $this->alertedAt;
    }

    public function alerted(DateTimeImmutable $at): void
    {
        $this->alertedAt = $at;
    }
}
