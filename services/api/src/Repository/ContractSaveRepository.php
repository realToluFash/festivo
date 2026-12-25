<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\ContractSave;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<ContractSave> */
final class ContractSaveRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ContractSave::class);
    }

    /** @return list<ContractSave> the saves not settled that began at or before `$before`, the oldest first */
    public function findOpenBegunBy(DateTimeImmutable $before): array
    {
        /** @var list<ContractSave> */
        return $this->createQueryBuilder('s')
            ->andWhere('s.settledAt IS NULL')
            ->andWhere('s.beganAt <= :before')
            ->setParameter('before', $before, Types::DATETIME_IMMUTABLE)
            ->orderBy('s.beganAt', 'ASC')
            ->addOrderBy('s.id', 'ASC')
            ->getQuery()
            ->getResult();
    }

    /** Written straight to the table, so it holds inside the transaction that saves the contract and after one that failed and closed the entity manager. */
    public function settle(Uuid $saveId, DateTimeImmutable $at): void
    {
        $this->getEntityManager()->getConnection()->executeStatement(
            'UPDATE contract_saves SET settled_at = :at WHERE id = :id AND settled_at IS NULL',
            ['at' => $at, 'id' => $saveId],
            ['at' => Types::DATETIME_IMMUTABLE, 'id' => 'uuid'],
        );
    }
}
