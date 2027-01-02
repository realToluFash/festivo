<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Invoice;
use App\Entity\NoticeEvidence;
use App\Entity\Organisation;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Vec;

/** @extends ServiceEntityRepository<NoticeEvidence> */
final class NoticeEvidenceRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, NoticeEvidence::class);
    }

    /** @return list<NoticeEvidence> newest first */
    public function findOf(Organisation $organisation): array
    {
        return $this->findBy(['organisation' => $organisation], ['enteredAt' => 'DESC', 'id' => 'DESC']);
    }

    /** @param list<Invoice> $payments
     *
     *  @return list<NoticeEvidence> the entries on these payments that no later one corrects */
    public function findStandingOn(array $payments): array
    {
        /** @var list<NoticeEvidence> */
        return $this->createQueryBuilder('e')
            ->leftJoin(NoticeEvidence::class, 'c', 'WITH', 'c.corrects = e')
            ->andWhere('c.id IS NULL')
            ->andWhere('e.invoice IN (:payments)')
            ->setParameter('payments', Vec\map($payments, static fn (Invoice $payment): string => $payment->getId()->toRfc4122()))
            ->orderBy('e.enteredAt', 'DESC')
            ->addOrderBy('e.id', 'DESC')
            ->getQuery()
            ->getResult();
    }
}
