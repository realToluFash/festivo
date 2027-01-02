<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\EventPerson;
use App\Entity\Guest;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Enum\EventStatus;
use App\Enum\EventType;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\ORM\QueryBuilder;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<Event> */
final class EventRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Event::class);
    }

    /**
     * Finished is Ended, or Live or Paused past its close: EventPhase's rule, as the clients group by it (sc-3594).
     *
     * `$onlyFor` narrows them to the events a Member has a role on (sc-29912).
     *
     * @return list<Event> unfinished soonest first, Finished most recently closed first, then by name
     */
    public function findPageInOrganisation(Organisation $organisation, bool $finished, DateTimeImmutable $now, int $page, int $perPage, ?Membership $onlyFor = null, EventSearch $search = new EventSearch()): array
    {
        /** @var list<Event> */
        return $this->searched($this->phaseIn($organisation, $finished, $now, $onlyFor), $search)
            ->orderBy($finished ? 'e.closesAt' : 'e.startsAtUtc', $finished ? 'DESC' : 'ASC')
            ->addOrderBy('e.name', 'ASC')
            ->addOrderBy('e.id', 'ASC')
            ->setFirstResult(($page - 1) * $perPage)
            ->setMaxResults($perPage)
            ->getQuery()
            ->getResult();
    }

    public function countPhaseInOrganisation(Organisation $organisation, bool $finished, DateTimeImmutable $now, ?Membership $onlyFor = null, EventSearch $search = new EventSearch()): int
    {
        return (int) $this->searched($this->phaseIn($organisation, $finished, $now, $onlyFor), $search)
            ->select('COUNT(e.id)')
            ->getQuery()
            ->getSingleScalarResult();
    }

    /**
     * The names on the hosts' lines of the events `$onlyFor` sees, each once whatever its case (sc-30302).
     *
     * @return list<string> alphabetical
     */
    public function findHostNamesInOrganisation(Organisation $organisation, ?Membership $onlyFor = null): array
    {
        /** @var list<array{hosts: list<string>}> $rows */
        $rows = $this->onlyFor($this->createQueryBuilder('e'), $onlyFor)
            ->select('e.hosts')
            ->andWhere('e.organisation = :organisation')
            ->setParameter('organisation', $organisation)
            ->orderBy('e.startsAtUtc', 'ASC')
            ->addOrderBy('e.id', 'ASC')
            ->getQuery()
            ->getArrayResult();
        $names = [];

        foreach ($rows as $row) {
            foreach ($row['hosts'] as $name) {
                $names[Str\lowercase($name)] ??= $name;
            }
        }

        return Vec\sort(Vec\values($names), static fn (string $a, string $b): int => Str\Byte\compare_ci($a, $b));
    }

    public function countInOrganisation(Organisation $organisation): int
    {
        return $this->count(['organisation' => $organisation]);
    }

    /** Live or Paused and not yet Finished: what the plan's active-events limit counts (sc-3586, "Decided, 21 Oct"). */
    public function countActiveIn(Organisation $organisation, DateTimeImmutable $now): int
    {
        return (int) $this->createQueryBuilder('e')
            ->select('COUNT(e.id)')
            ->andWhere('e.organisation = :organisation')
            ->andWhere('e.status IN (:active)')
            ->andWhere('e.closesAt > :now')
            ->setParameter('organisation', $organisation)
            ->setParameter('active', [EventStatus::Live->value, EventStatus::Paused->value])
            ->setParameter('now', $now->setTimezone(new DateTimeZone('UTC')), 'datetime_immutable')
            ->getQuery()
            ->getSingleScalarResult();
    }

    /** @return list<Event> Live or Paused, begun and not yet at their end: what keeps the plan it began under (sc-97). */
    public function findUnderwayIn(Uuid $organisationId, DateTimeImmutable $now): array
    {
        $now = $now->setTimezone(new DateTimeZone('UTC'));

        return Type\vec(Type\instance_of(Event::class))->coerce($this->createQueryBuilder('e')
            ->andWhere('e.organisation = :organisation')
            ->andWhere('e.status IN (:active)')
            ->andWhere('e.startsAtUtc <= :now')
            ->andWhere('e.endsAtUtc > :now')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->setParameter('active', [EventStatus::Live->value, EventStatus::Paused->value])
            ->setParameter('now', $now, 'datetime_immutable')
            ->getQuery()
            ->getResult());
    }

    /**
     * Of the events not yet finished, drafts included, the one with the most guests and companions, whatever their reply: People per event's row on Plan and billing (sc-3934).
     *
     * @return ?array{name: string, people: int}
     */
    public function findLargestUnfinishedIn(Organisation $organisation, DateTimeImmutable $now): ?array
    {
        $rows = $this->phaseIn($organisation, false, $now, null)
            ->select('e.name AS name, COUNT(g.id) AS people')
            ->leftJoin(Guest::class, 'g', 'WITH', 'g.event = e AND g.removedAt IS NULL')
            ->groupBy('e.id, e.name')
            ->orderBy('people', 'DESC')
            ->addOrderBy('e.id', 'ASC')
            ->setMaxResults(1)
            ->getQuery()
            ->getArrayResult();

        return [] === $rows ? null : Type\shape(['name' => Type\string(), 'people' => Type\int()])->coerce($rows[0]);
    }

    /** Of the events not yet finished, drafts included, those holding more than `$people` guests and companions (sc-3935). */
    public function countUnfinishedOver(Organisation $organisation, DateTimeImmutable $now, int $people): int
    {
        return Iter\count(
            $this
                ->phaseIn($organisation, false, $now, null)
                ->select('e.id')
                ->innerJoin(Guest::class, 'g', 'WITH', 'g.event = e AND g.removedAt IS NULL')
                ->groupBy('e.id')
                ->having('COUNT(g.id) > :people')
                ->setParameter('people', $people)
                ->getQuery()
                ->getArrayResult(),
        );
    }

    /** Of those {@see countActiveIn} counts, the one that closes first: its end frees a place (sc-3930). */
    public function findFirstToCloseIn(Organisation $organisation, DateTimeImmutable $now): ?Event
    {
        return $this->createQueryBuilder('e')
            ->andWhere('e.organisation = :organisation')
            ->andWhere('e.status IN (:active)')
            ->andWhere('e.closesAt > :now')
            ->setParameter('organisation', $organisation)
            ->setParameter('active', [EventStatus::Live->value, EventStatus::Paused->value])
            ->setParameter('now', $now->setTimezone(new DateTimeZone('UTC')), 'datetime_immutable')
            ->orderBy('e.closesAt', 'ASC')
            ->addOrderBy('e.id', 'ASC')
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();
    }

    private function phaseIn(Organisation $organisation, bool $finished, DateTimeImmutable $now, ?Membership $onlyFor): QueryBuilder
    {
        $over = 'e.status = :ended OR (e.status IN (:active) AND e.closesAt <= :now)';

        return $this->onlyFor($this->createQueryBuilder('e'), $onlyFor)
            ->andWhere('e.organisation = :organisation')
            ->andWhere($finished ? $over : 'NOT (' . $over . ')')
            ->setParameter('organisation', $organisation)
            ->setParameter('ended', EventStatus::Ended->value)
            ->setParameter('active', [EventStatus::Live->value, EventStatus::Paused->value])
            ->setParameter('now', $now->setTimezone(new DateTimeZone('UTC')), 'datetime_immutable');
    }

    public function findEvenDeleted(Uuid $id): ?Event
    {
        $filters = $this->getEntityManager()->getFilters();
        $filtered = $filters->isEnabled('soft_delete');

        if ($filtered) {
            $filters->disable('soft_delete');
        }

        try {
            return $this->find($id);
        } finally {
            if ($filtered) {
                $filters->enable('soft_delete');
            }
        }
    }

    /**
     * Every event of the organisation, and those deleted after $deletedAfter, which a subscribed calendar is told are cancelled (sc-3626).
     *
     * @return list<Event> soonest first
     */
    public function findForCalendarFeed(Organisation $organisation, DateTimeImmutable $deletedAfter, ?Membership $onlyFor = null): array
    {
        $filters = $this->getEntityManager()->getFilters();
        $filtered = $filters->isEnabled('soft_delete');

        if ($filtered) {
            $filters->disable('soft_delete');
        }

        try {
            /** @var list<Event> */
            return $this->onlyFor($this->createQueryBuilder('e'), $onlyFor)
                ->andWhere('e.organisation = :organisation')
                ->andWhere('e.deletedAt IS NULL OR e.deletedAt > :since')
                ->setParameter('organisation', $organisation)
                ->setParameter('since', $deletedAfter->setTimezone(new DateTimeZone('UTC')), 'datetime_immutable')
                ->orderBy('e.startsAtUtc', 'ASC')
                ->addOrderBy('e.id', 'ASC')
                ->getQuery()
                ->getResult();
        } finally {
            if ($filtered) {
                $filters->enable('soft_delete');
            }
        }
    }

    public function findOrganisationIdOf(Uuid $eventId): ?Uuid
    {
        $id = $this->createQueryBuilder('e')
            ->select('IDENTITY(e.organisation)')
            ->andWhere('e.id = :id')
            ->setParameter('id', $eventId, 'uuid')
            ->getQuery()
            ->getOneOrNullResult();

        return \is_array($id) && \is_string($id[1] ?? null) ? Uuid::fromString($id[1]) : null;
    }

    private function searched(QueryBuilder $query, EventSearch $search): QueryBuilder
    {
        if (null !== $search->term) {
            $query
                ->andWhere('FOLDED(e.name) LIKE FOLDED(:term) OR FOLDED(e.venueName) LIKE FOLDED(:term)')
                ->setParameter('term', NameSearch::anywhere($search->term));
        }

        if ([] !== $search->types) {
            $query
                ->andWhere('e.type IN (:types)')
                ->setParameter('types', Vec\map($search->types, static fn (EventType $type): string => $type->value));
        }

        if (null !== $search->from) {
            $query
                ->andWhere('e.endsAt > :from')
                ->setParameter('from', $search->from, 'datetime_immutable');
        }

        if (null !== $search->to) {
            $query
                ->andWhere('e.startsAt < :dayAfterTo')
                ->setParameter('dayAfterTo', $search->to->modify('+1 day'), 'datetime_immutable');
        }

        if ([] !== $search->hosts) {
            $query->andWhere($query->expr()->orX(...Vec\map_with_key(
                $search->hosts,
                static fn (int $index, string $host): string => 'HOLDS_NAME(e.hosts, :host' . $index . ') = true',
            )));

            foreach ($search->hosts as $index => $host) {
                $query->setParameter('host' . $index, $host);
            }
        }

        return $query;
    }

    /**
     * Search's events (sc-39534), matched by name or venue as Events' own field matches them.
     *
     * @param list<Uuid>|null $within the events the caller may open; null for every one of the organisation
     *
     * @return list<Event> names beginning with the term first, then the rest, each alphabetical
     */
    public function findNamedLike(Organisation $organisation, string $term, ?array $within, int $most): array
    {
        if ([] === $within) {
            return [];
        }

        /** @var list<Event> */
        return $this->namedLike($organisation, $term, $within)
            ->addSelect('CASE WHEN FOLDED(e.name) LIKE FOLDED(:start) THEN 0 ELSE 1 END AS HIDDEN later')
            ->addSelect('FOLDED(e.name) AS HIDDEN folded')
            ->setParameter('start', NameSearch::start($term))
            ->orderBy('later', 'ASC')
            ->addOrderBy('folded', 'ASC')
            ->addOrderBy('e.startsAtUtc', 'ASC')
            ->addOrderBy('e.id', 'ASC')
            ->setMaxResults($most)
            ->getQuery()
            ->getResult();
    }

    /** @param list<Uuid>|null $within */
    public function countNamedLike(Organisation $organisation, string $term, ?array $within): int
    {
        return [] === $within ? 0 : (int) $this->namedLike($organisation, $term, $within)
            ->select('COUNT(e.id)')
            ->getQuery()
            ->getSingleScalarResult();
    }

    /** @param list<Uuid>|null $within */
    private function namedLike(Organisation $organisation, string $term, ?array $within): QueryBuilder
    {
        $query = $this->searched($this->createQueryBuilder('e'), new EventSearch(term: $term))
            ->andWhere('e.organisation = :organisation')
            ->setParameter('organisation', $organisation);

        return null === $within ? $query : $query->andWhere('e.id IN (:within)')->setParameter('within', NameSearch::ids($within));
    }

    private function onlyFor(QueryBuilder $query, ?Membership $member): QueryBuilder
    {
        if (null === $member) {
            return $query;
        }

        return $query
            ->andWhere('EXISTS (SELECT 1 FROM ' . EventPerson::class . ' p WHERE p.event = e AND p.membership = :member)')
            ->setParameter('member', $member);
    }
}
