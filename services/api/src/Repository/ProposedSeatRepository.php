<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Guest;
use App\Entity\ProposedSeat;
use App\Entity\SeatProposal;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<ProposedSeat> */
final class ProposedSeatRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ProposedSeat::class);
    }

    /** @return list<ProposedSeat> by seat within each table */
    public function findIn(SeatProposal $proposal): array
    {
        return $this->findBy(['proposal' => $proposal], ['seat' => 'ASC']);
    }

    /**
     * @param list<Guest> $guests
     *
     * @return list<ProposedSeat>
     */
    public function findOfGuests(array $guests): array
    {
        return [] === $guests ? [] : $this->findBy(['guest' => $guests]);
    }
}
