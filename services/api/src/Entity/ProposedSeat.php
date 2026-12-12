<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A chair Auto-seat proposes for a guest (sc-4019): free in every count, print and export until accepted, and kept after Accept so Undo brings it back. */
#[ORM\Entity]
#[ORM\Table(name: 'proposed_seats')]
#[ORM\UniqueConstraint(name: 'uniq_proposed_seat_guest', columns: ['proposal_id', 'guest_id'])]
#[ORM\UniqueConstraint(name: 'uniq_proposed_seat_chair', columns: ['proposal_id', 'table_id', 'seat'])]
class ProposedSeat
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: SeatProposal::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private SeatProposal $proposal;

    #[ORM\ManyToOne(targetEntity: SeatingTable::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private SeatingTable $table;

    #[ORM\Column(type: Types::SMALLINT)]
    private int $seat;

    #[ORM\ManyToOne(targetEntity: Guest::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Guest $guest;

    public function __construct(SeatProposal $proposal, SeatingTable $table, int $seat, Guest $guest)
    {
        $this->id = Uuid::v7();
        $this->proposal = $proposal;
        $this->table = $table;
        $this->seat = $seat;
        $this->guest = $guest;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getProposal(): SeatProposal
    {
        return $this->proposal;
    }

    public function getTable(): SeatingTable
    {
        return $this->table;
    }

    public function getSeat(): int
    {
        return $this->seat;
    }

    public function getGuest(): Guest
    {
        return $this->guest;
    }
}
