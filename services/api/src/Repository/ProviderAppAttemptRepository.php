<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\ProviderAppAttempt;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<ProviderAppAttempt> */
final class ProviderAppAttemptRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ProviderAppAttempt::class);
    }

    public function findOneByStateHash(string $stateHash): ?ProviderAppAttempt
    {
        return $this->findOneBy(['stateHash' => $stateHash]);
    }

    public function findOneByHandleHash(string $handleHash): ?ProviderAppAttempt
    {
        return $this->findOneBy(['handleHash' => $handleHash]);
    }
}
