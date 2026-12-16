<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\GuestErasure;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\ArrayParameterType;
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

    /**
     * The latest erasure covering any of these guests, finished or not.
     *
     * @param list<string> $guestIds
     */
    public function latestCovering(array $guestIds): ?GuestErasure
    {
        if ([] === $guestIds) {
            return null;
        }

        $id = $this->getEntityManager()->getConnection()->fetchOne(
            'SELECT id FROM guest_erasures WHERE jsonb_exists_any(guest_ids, ARRAY[:ids]::text[]) ORDER BY asked_at DESC LIMIT 1',
            ['ids' => $guestIds],
            ['ids' => ArrayParameterType::STRING],
        );

        return false === $id ? null : $this->find($id);
    }
}
