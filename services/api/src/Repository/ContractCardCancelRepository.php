<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\ContractCardCancel;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<ContractCardCancel> */
final class ContractCardCancelRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ContractCardCancel::class);
    }

    public function isCancelled(?string $subscriptionRef): bool
    {
        return null !== $subscriptionRef && null !== $this->findOneBy(['subscriptionRef' => $subscriptionRef]);
    }

    /**
     * Unconfirmed, or confirmed for a term that started since `$since`: a renewal Paddle charged before the cancel can still be listed paid after it.
     *
     * @return list<ContractCardCancel>
     */
    public function findOpen(DateTimeImmutable $since): array
    {
        /** @var list<ContractCardCancel> */
        return $this->createQueryBuilder('c')
            ->andWhere('c.confirmedAt IS NULL OR c.termStartedAt >= :since')
            ->setParameter('since', $since, Types::DATETIME_IMMUTABLE)
            ->orderBy('c.termStartedAt', 'ASC')
            ->getQuery()
            ->getResult();
    }
}
