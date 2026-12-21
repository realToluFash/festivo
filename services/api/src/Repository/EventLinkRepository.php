<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\EventLink;
use App\Enum\LinkPurpose;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;

/** @extends ServiceEntityRepository<EventLink> */
final class EventLinkRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, EventLink::class);
    }

    /** @return array<string, EventLink> the links not yet replaced, by key */
    public function findCurrentOn(Event $event, LinkPurpose $purpose): array
    {
        $links = [];

        foreach ($this->findBy(['event' => $event, 'purpose' => $purpose, 'replacedAt' => null]) as $link) {
            $links[$link->getKey()] = $link;
        }

        return $links;
    }

    /** @return array<string, DateTimeImmutable> when each key's link was last replaced */
    public function findLastReplacedOn(Event $event, LinkPurpose $purpose): array
    {
        $rows = $this->createQueryBuilder('l')
            ->select('l.key AS linkKey', 'MAX(l.replacedAt) AS replacedAt')
            ->andWhere('l.event = :event')
            ->andWhere('l.purpose = :purpose')
            ->andWhere('l.replacedAt IS NOT NULL')
            ->setParameter('event', $event)
            ->setParameter('purpose', $purpose)
            ->groupBy('l.key')
            ->getQuery()
            ->getArrayResult();
        $last = [];

        foreach (Type\vec(Type\shape(['linkKey' => Type\string(), 'replacedAt' => Type\string()]))->coerce($rows) as $row) {
            $last[$row['linkKey']] = new DateTimeImmutable($row['replacedAt']);
        }

        return $last;
    }

    /** Joined to its event, so a deleted event's link finds nothing. */
    public function findOneByTokenHash(LinkPurpose $purpose, string $tokenHash): ?EventLink
    {
        $link = $this->createQueryBuilder('l')
            ->addSelect('e', 'o')
            ->innerJoin('l.event', 'e')
            ->innerJoin('e.organisation', 'o')
            ->andWhere('l.tokenHash = :hash')
            ->andWhere('l.purpose = :purpose')
            ->setParameter('hash', $tokenHash)
            ->setParameter('purpose', $purpose)
            ->getQuery()
            ->getOneOrNullResult();

        return $link instanceof EventLink ? $link : null;
    }
}
