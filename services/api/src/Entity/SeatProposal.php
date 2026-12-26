<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/**
 * Auto-seat by group's proposal (sc-4019): one per event, seen by every editor and replaced by the next run. Its chairs are ProposedSeat rows; nothing here seats anybody.
 *
 * @phpstan-type LeftOver array{guestId: string, size: int, reason: string}
 */
#[ORM\Entity]
#[ORM\Table(name: 'seat_proposals')]
#[ORM\Index(name: 'idx_seat_proposal_proposed_by', columns: ['proposed_by_id'], options: ['where' => 'proposed_by_id IS NOT NULL'])]
class SeatProposal
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\OneToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, unique: true, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\ManyToOne(targetEntity: SeatingPlan::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private SeatingPlan $plan;

    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $proposedById;

    #[ORM\Column(type: Types::STRING, length: 200)]
    private string $proposedByName;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $proposedAt;

    /** @var list<LeftOver> each party it could not place, by its lead, in the order it tried them */
    #[ORM\Column(type: Types::JSON)]
    private array $leftOver;

    /** @var array<string, string> by table id, what the table was at Propose; a table that is no longer so refuses its Accept */
    #[ORM\Column(type: Types::JSON)]
    private array $stamps;

    /**
     * @param list<LeftOver>        $leftOver
     * @param array<string, string> $stamps
     */
    public function __construct(Event $event, SeatingPlan $plan, User $proposedBy, DateTimeImmutable $proposedAt, array $leftOver, array $stamps)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->plan = $plan;
        $this->proposedById = $proposedBy->getId();
        $this->proposedByName = $proposedBy->getName();
        $this->proposedAt = $proposedAt;
        $this->leftOver = $leftOver;
        $this->stamps = $stamps;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getPlan(): SeatingPlan
    {
        return $this->plan;
    }

    public function getProposedByName(): string
    {
        return $this->proposedByName;
    }

    public function getProposedAt(): DateTimeImmutable
    {
        return $this->proposedAt;
    }

    /** @return list<LeftOver> */
    public function getLeftOver(): array
    {
        return $this->leftOver;
    }

    /** @return array<string, string> */
    public function getStamps(): array
    {
        return $this->stamps;
    }
}
