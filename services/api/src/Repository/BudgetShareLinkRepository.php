<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\BudgetShareLink;
use App\Entity\Event;
use App\Entity\Payer;
use App\Http\Access\Interfaces\EventScopedRepositoryInterface;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<BudgetShareLink> */
final class BudgetShareLinkRepository extends ServiceEntityRepository implements EventScopedRepositoryInterface
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, BudgetShareLink::class);
    }

    public function loads(): string
    {
        return BudgetShareLink::class;
    }

    public function findOneInEvent(Uuid $eventId, Uuid $id): ?BudgetShareLink
    {
        return $this->findOneBy(['event' => $eventId, 'id' => $id]);
    }

    /** @return list<BudgetShareLink> newest first */
    public function findOnEvent(Event $event): array
    {
        return $this->findBy(['event' => $event], ['id' => 'DESC']);
    }

    /** @return list<BudgetShareLink> a payer's share's links, newest first */
    public function findForPayer(Payer $payer): array
    {
        return $this->findBy(['payer' => $payer], ['id' => 'DESC']);
    }

    public function findOneByTokenHash(string $tokenHash): ?BudgetShareLink
    {
        /** @var ?BudgetShareLink */
        return $this->createQueryBuilder('l')
            ->innerJoin('l.event', 'e')
            ->addSelect('e')
            ->where('l.tokenHash = :tokenHash')
            ->andWhere('e.deletedAt IS NULL')
            ->setParameter('tokenHash', $tokenHash)
            ->getQuery()
            ->getOneOrNullResult();
    }
}
