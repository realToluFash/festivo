<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\GuestErasure;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<GuestErasure> */
final class GuestErasureRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, GuestErasure::class);
    }

    /** @return list<GuestErasure> */
    public function findUnfinished(): array
    {
        return $this->findBy(['finishedAt' => null], ['askedAt' => 'ASC']);
    }

    /** Whether an erasure of this guest has been confirmed and has not finished. */
    public function isErasing(string $guestId): bool
    {
        return false !== $this->getEntityManager()->getConnection()->fetchOne(
            'SELECT 1 FROM guest_erasures WHERE finished_at IS NULL AND jsonb_exists(guest_ids, :id)',
            ['id' => $guestId],
        );
    }
}
