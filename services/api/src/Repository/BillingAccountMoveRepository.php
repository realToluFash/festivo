<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\BillingAccount;
use App\Entity\BillingAccountMove;
use App\Entity\Subscription;
use App\Enum\BillingAccountMoveKind;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<BillingAccountMove> */
final class BillingAccountMoveRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, BillingAccountMove::class);
    }

    public function findOf(Subscription $subscription): ?BillingAccountMove
    {
        return $this->findOneBy(['subscription' => $subscription]);
    }

    /** @return list<BillingAccountMove> */
    public function findJoining(BillingAccount $account): array
    {
        return $this->findBy(['billingAccount' => $account, 'kind' => BillingAccountMoveKind::Join]);
    }

    /** @return list<BillingAccountMove> */
    public function findLeaving(BillingAccount $account): array
    {
        return $this->findBy(['billingAccount' => $account, 'kind' => BillingAccountMoveKind::Leave]);
    }

    /** @return list<BillingAccountMove> due by `$now`, and every join still waiting on an open payment */
    public function findToCarryOut(DateTimeImmutable $now): array
    {
        /** @var list<BillingAccountMove> */
        return $this->createQueryBuilder('m')
            ->andWhere('m.dueAt <= :now OR m.dueAt IS NULL')
            ->setParameter('now', $now)
            ->orderBy('m.chosenAt', 'ASC')
            ->getQuery()
            ->getResult();
    }
}
