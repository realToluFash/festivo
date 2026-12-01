<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\CueLink;
use App\Entity\Event;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;

/** @extends ServiceEntityRepository<CueLink> */
final class CueLinkRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, CueLink::class);
    }

    /** @return array<string, CueLink> the links not yet replaced, by owner key */
    public function findCurrentOn(Event $event): array
    {
        $links = [];

        foreach ($this->findBy(['event' => $event, 'replacedAt' => null]) as $link) {
            $links[$link->getOwnerKey()] = $link;
        }

        return $links;
    }

    /** @return array<string, DateTimeImmutable> when each owner key's link was last replaced */
    public function findLastReplacedOn(Event $event): array
    {
        $rows = $this->createQueryBuilder('l')
            ->select('l.ownerKey AS ownerKey', 'MAX(l.replacedAt) AS replacedAt')
            ->andWhere('l.event = :event')
            ->andWhere('l.replacedAt IS NOT NULL')
            ->setParameter('event', $event)
            ->groupBy('l.ownerKey')
            ->getQuery()
            ->getArrayResult();
        $last = [];

        foreach (Type\vec(Type\shape(['ownerKey' => Type\string(), 'replacedAt' => Type\string()]))->coerce($rows) as $row) {
            $last[$row['ownerKey']] = new DateTimeImmutable($row['replacedAt']);
        }

        return $last;
    }

    /** Joined to its event, so a deleted event's link finds nothing. */
    public function findOneByTokenHash(string $tokenHash): ?CueLink
    {
        $link = $this->createQueryBuilder('l')
            ->addSelect('e', 'o')
            ->innerJoin('l.event', 'e')
            ->innerJoin('e.organisation', 'o')
            ->andWhere('l.tokenHash = :hash')
            ->setParameter('hash', $tokenHash)
            ->getQuery()
            ->getOneOrNullResult();

        return $link instanceof CueLink ? $link : null;
    }
}
