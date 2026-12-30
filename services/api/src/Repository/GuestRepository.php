<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestGroup;
use App\Entity\Organisation;
use App\Enum\EventStatus;
use App\Http\Access\Interfaces\EventScopedRepositoryInterface;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\QueryBuilder;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<Guest> */
final class GuestRepository extends ServiceEntityRepository implements EventScopedRepositoryInterface
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Guest::class);
    }

    public function loads(): string
    {
        return Guest::class;
    }

    public function findOneInEvent(Uuid $eventId, Uuid $id): ?Guest
    {
        return $this->findOneBy(['event' => $eventId, 'id' => $id, 'removedAt' => null]);
    }

    /**
     * @param list<string> $ids
     *
     * @return list<Guest> those of them on this event's list, in one query
     */
    public function findManyInEvent(Uuid $eventId, array $ids): array
    {
        $valid = Vec\filter($ids, Uuid::isValid(...));

        if ([] === $valid) {
            return [];
        }

        /** @var list<Guest> */
        return $this->createQueryBuilder('g')
            ->where('g.event = :event')
            ->andWhere('g.removedAt IS NULL')
            ->andWhere('g.id IN (:ids)')
            ->setParameter('event', $eventId, 'uuid')
            ->setParameter('ids', Vec\map($valid, static fn (string $id): string => Uuid::fromString($id)->toRfc4122()))
            ->getQuery()
            ->getResult();
    }

    /**
     * Search's guests (sc-39534): the hosts on the lists of the events the caller may open their guests on, by name.
     *
     * @param list<Uuid>|null $within those events; null for every event of the organisation
     *
     * @return list<Guest> names beginning with the term first, then the rest, each alphabetical; two of one name by their event's start
     */
    public function findNamedLike(Organisation $organisation, string $term, ?array $within, int $most): array
    {
        if ([] === $within) {
            return [];
        }

        /** @var list<Guest> */
        return $this->namedLike($organisation, $term, $within)
            ->addSelect('e')
            ->addSelect('CASE WHEN FOLDED(g.fullName) LIKE FOLDED(:start) THEN 0 ELSE 1 END AS HIDDEN later')
            ->addSelect('FOLDED(g.fullName) AS HIDDEN folded')
            ->setParameter('start', NameSearch::start($term))
            ->orderBy('later', 'ASC')
            ->addOrderBy('folded', 'ASC')
            ->addOrderBy('e.startsAtUtc', 'ASC')
            ->addOrderBy('g.id', 'ASC')
            ->setMaxResults($most)
            ->getQuery()
            ->getResult();
    }

    /** @param list<Uuid>|null $within */
    public function countNamedLike(Organisation $organisation, string $term, ?array $within): int
    {
        return [] === $within ? 0 : (int) $this->namedLike($organisation, $term, $within)
            ->select('COUNT(g.id)')
            ->getQuery()
            ->getSingleScalarResult();
    }

    /** @param list<Uuid>|null $within */
    private function namedLike(Organisation $organisation, string $term, ?array $within): QueryBuilder
    {
        $query = $this->createQueryBuilder('g')
            ->innerJoin('g.event', 'e')
            ->andWhere('e.organisation = :organisation')
            ->andWhere('g.host IS NULL')
            ->andWhere('g.removedAt IS NULL')
            ->andWhere('FOLDED(g.fullName) LIKE FOLDED(:term)')
            ->setParameter('organisation', $organisation)
            ->setParameter('term', NameSearch::anywhere($term));

        return null === $within ? $query : $query->andWhere('e.id IN (:within)')->setParameter('within', NameSearch::ids($within));
    }

    /** @return list<Guest> hosts and companions alike, each companion in its place */
    public function findOnList(Event $event): array
    {
        /** @var list<Guest> */
        return $this->onList($event)->getQuery()->getResult();
    }

    /** @return array{emails: array<string, true>, mobiles: array<string, true>} the listed people's emails, lowercased, and mobiles, without loading anyone */
    public function findContactsOnList(Event $event): array
    {
        $rows = Type\vec(Type\shape(['email' => Type\nullable(Type\string()), 'mobile' => Type\nullable(Type\string())]))
            ->coerce($this->onList($event)
                ->select('LOWER(g.email) AS email', 'g.mobile AS mobile')
                ->resetDQLPart('orderBy')
                ->getQuery()
                ->getScalarResult());
        $contacts = ['emails' => [], 'mobiles' => []];

        foreach ($rows as $row) {
            if (null !== $row['email']) {
                $contacts['emails'][$row['email']] = true;
            }

            if (null !== $row['mobile']) {
                $contacts['mobiles'][$row['mobile']] = true;
            }
        }

        return $contacts;
    }

    /** @return list<Guest> the list's hosts after `$after` in its order, at most `$limit` of them */
    public function findHostsOnListAfter(Event $event, ?Guest $after, int $limit): array
    {
        /** @var list<Guest> */
        return $this->after($this->onList($event)->andWhere('g.host IS NULL'), $after)->setMaxResults($limit)->getQuery()->getResult();
    }

    /**
     * @param list<Guest> $hosts
     *
     * @return list<Guest> their companions still on the list, each in its place
     */
    public function findCompanionsOnListOf(array $hosts): array
    {
        if ([] === $hosts) {
            return [];
        }

        /** @var list<Guest> */
        return $this->createQueryBuilder('g')
            ->where('g.host IN (:hosts)')
            ->andWhere('g.removedAt IS NULL')
            ->setParameter('hosts', $hosts)
            ->orderBy('g.position', 'ASC')
            ->addOrderBy('g.id', 'ASC')
            ->getQuery()
            ->getResult();
    }

    /**
     * @param list<Event> $events
     *
     * @return list<Guest> every list's hosts and companions, loaded together
     */
    public function findOnListsOf(array $events): array
    {
        if ([] === $events) {
            return [];
        }

        return $this->findBy(['event' => $events, 'removedAt' => null]);
    }

    /** @return list<Guest> the hosts in it; their companions follow them */
    public function findInGroup(GuestGroup $group): array
    {
        return $this->findBy(['group' => $group, 'removedAt' => null]);
    }

    /** Guests and companions together: the Guests header's N. */
    public function countPeople(Event $event): int
    {
        return Type\int()->coerce($this->createQueryBuilder('g')
            ->select('COUNT(g.id)')
            ->where('g.event = :event')
            ->andWhere('g.removedAt IS NULL')
            ->setParameter('event', $event->getId(), 'uuid')
            ->getQuery()
            ->getSingleScalarResult());
    }

    /**
     * Of these events, the ids of those with at least one guest on the list Invited now (sc-3788).
     *
     * @param list<Event> $events
     *
     * @return array<string, true> keyed by the event's id
     */
    public function eventsWithInvited(array $events): array
    {
        if ([] === $events) {
            return [];
        }

        $ids = $this->createQueryBuilder('g')
            ->select('DISTINCT IDENTITY(g.event) AS event')
            ->where('g.event IN (:events)')
            ->andWhere('g.removedAt IS NULL')
            ->andWhere('g.invitedAt IS NOT NULL')
            ->setParameter('events', $events)
            ->getQuery()
            ->getSingleColumnResult();

        $found = [];
        foreach ($ids as $id) {
            $found[Uuid::fromString(Type\string()->coerce($id))->toRfc4122()] = true;
        }

        return $found;
    }

    /** Guests and companions on every event the organisation still has. */
    public function countInOrganisation(Organisation $organisation): int
    {
        return Type\int()->coerce($this->createQueryBuilder('g')
            ->select('COUNT(g.id)')
            ->innerJoin('g.event', 'e')
            ->where('e.organisation = :organisation')
            ->andWhere('g.removedAt IS NULL')
            ->setParameter('organisation', $organisation->getId(), 'uuid')
            ->getQuery()
            ->getSingleScalarResult());
    }

    public function findOneNamed(Event $event, string $nameKey, ?Guest $other = null): ?Guest
    {
        return $this->findNamed($event, $nameKey, 1, $other)[0] ?? null;
    }

    /** @return list<Guest> guests and companions alike, at most `$most` */
    public function findNamed(Event $event, string $nameKey, int $most, ?Guest $other = null): array
    {
        $query = $this->createQueryBuilder('g')
            ->where('g.event = :event')
            ->andWhere('g.nameKey = :key')
            ->andWhere('g.removedAt IS NULL')
            ->andWhere('g.erasedAt IS NULL')
            ->setParameter('event', $event->getId(), 'uuid')
            ->setParameter('key', $nameKey)
            ->setMaxResults($most);

        if (null !== $other) {
            $query->andWhere('g.id <> :other')->setParameter('other', $other->getId(), 'uuid');
        }

        /** @var list<Guest> */
        return $query->getQuery()->getResult();
    }

    /** A guest on the list, not a companion, and only on this event: anything else is not found. */
    public function findHostOn(Event $event, string $id): ?Guest
    {
        if (!Uuid::isValid($id)) {
            return null;
        }

        /** @var ?Guest */
        return $this->createQueryBuilder('g')
            ->where('g.event = :event')
            ->andWhere('g.host IS NULL')
            ->andWhere('g.id = :id')
            ->andWhere('g.removedAt IS NULL')
            ->setParameter('event', $event->getId(), 'uuid')
            ->setParameter('id', Uuid::fromString($id), 'uuid')
            ->getQuery()
            ->getOneOrNullResult();
    }

    /** A guest of this event taken off the list and still inside their undo (sc-3774); once erased, or never removed, null. */
    public function findRemovedHostOn(Event $event, string $id): ?Guest
    {
        if (!Uuid::isValid($id)) {
            return null;
        }

        /** @var ?Guest */
        return $this->createQueryBuilder('g')
            ->where('g.event = :event')
            ->andWhere('g.host IS NULL')
            ->andWhere('g.id = :id')
            ->andWhere('g.removedAt IS NOT NULL')
            ->setParameter('event', $event->getId(), 'uuid')
            ->setParameter('id', Uuid::fromString($id), 'uuid')
            ->getQuery()
            ->getOneOrNullResult();
    }

    /** @return list<Guest> hosts whose removal began at or before the cutoff and was never undone or erased */
    public function findRemovedBefore(DateTimeImmutable $cutoff): array
    {
        /** @var list<Guest> */
        return $this->createQueryBuilder('g')
            ->where('g.host IS NULL')
            ->andWhere('g.removedAt <= :cutoff')
            ->setParameter('cutoff', $cutoff, 'datetime_immutable')
            ->getQuery()
            ->getResult();
    }

    /**
     * Hosts on the list among these ids, locked for the action that acts on them; any other id, an erased guest's included (sc-30193), is not a guest it can act on (sc-3776).
     *
     * @param list<string> $ids
     *
     * @return list<Guest>
     */
    public function lockHostsOn(Event $event, array $ids): array
    {
        $valid = Vec\filter($ids, Uuid::isValid(...));

        if ([] === $valid) {
            return [];
        }

        /** @var list<Guest> */
        return $this->createQueryBuilder('g')
            ->where('g.event = :event')
            ->andWhere('g.host IS NULL')
            ->andWhere('g.removedAt IS NULL')
            ->andWhere('g.erasedAt IS NULL')
            ->andWhere('g.id IN (:ids)')
            ->setParameter('event', $event->getId(), 'uuid')
            ->setParameter('ids', Vec\map($valid, static fn (string $id): string => Uuid::fromString($id)->toRfc4122()))
            ->orderBy('g.position', 'ASC')
            ->addOrderBy('g.id', 'ASC')
            ->getQuery()
            ->setLockMode(LockMode::PESSIMISTIC_WRITE)
            ->getResult();
    }

    /** @return list<Guest> the hosts one many-guest removal took, locked, in their places */
    public function lockRemovedTogether(Event $event, string $removalId): array
    {
        if (!Uuid::isValid($removalId)) {
            return [];
        }

        /** @var list<Guest> */
        return $this->createQueryBuilder('g')
            ->where('g.event = :event')
            ->andWhere('g.host IS NULL')
            ->andWhere('g.removalId = :removal')
            ->andWhere('g.removedAt IS NOT NULL')
            ->setParameter('event', $event->getId(), 'uuid')
            ->setParameter('removal', Uuid::fromString($removalId), 'uuid')
            ->orderBy('g.position', 'ASC')
            ->addOrderBy('g.id', 'ASC')
            ->getQuery()
            ->setLockMode(LockMode::PESSIMISTIC_WRITE)
            ->getResult();
    }

    /** Before a guest's own row is locked, the order a page message takes them in: the event taken second deadlocks with the message (sc-211699). */
    public function holdEventOf(Uuid $guestId): void
    {
        $this->getEntityManager()->getConnection()->executeStatement(
            'SELECT 1 FROM events WHERE id = (SELECT event_id FROM guests WHERE id = :guest) FOR KEY SHARE',
            ['guest' => $guestId->toRfc4122()],
        );
    }

    /** @return list<Guest> in their places under the host */
    public function findCompanionsOf(Guest $host): array
    {
        /** @var list<Guest> */
        return $this->createQueryBuilder('g')
            ->where('g.host = :host')
            ->setParameter('host', $host->getId(), 'uuid')
            ->orderBy('g.position', 'ASC')
            ->addOrderBy('g.id', 'ASC')
            ->getQuery()
            ->getResult();
    }

    /** The guest added last with this number, whichever the organisation: whose language a keyword is answered in (sc-3946). */
    public function findLatestByMobile(string $mobile): ?Guest
    {
        return $this->findOneBy(['mobile' => $mobile, 'removedAt' => null], ['id' => 'DESC']);
    }

    /** Only through an event that is neither deleted nor a Draft, so their links answer as unknown ones and a restore brings them back (sc-1526, sc-3591). */
    public function findOneByLink(#[SensitiveParameter] string $token): ?Guest
    {
        /** @var ?Guest */
        return $this->createQueryBuilder('g')
            ->innerJoin('g.event', 'e')
            ->where('g.linkToken = :token')
            ->andWhere('g.host IS NULL')
            ->andWhere('e.deletedAt IS NULL')
            ->andWhere('e.status != :draft')
            ->setParameter('token', $token)
            ->setParameter('draft', EventStatus::Draft->value)
            ->getQuery()
            ->getOneOrNullResult();
    }

    /** As findOneByLink, and also on a deleted event, which the guest's calendar shows as cancelled until its restore window closes (sc-3627). */
    public function findOneForCalendar(#[SensitiveParameter] string $token): ?Guest
    {
        $filters = $this->getEntityManager()->getFilters();
        $filtered = $filters->isEnabled('soft_delete');

        if ($filtered) {
            $filters->disable('soft_delete');
        }

        try {
            /** @var ?Guest */
            return $this->createQueryBuilder('g')
                ->innerJoin('g.event', 'e')
                ->addSelect('e')
                ->where('g.linkToken = :token')
                ->andWhere('g.host IS NULL')
                ->andWhere('e.status != :draft')
                ->setParameter('token', $token)
                ->setParameter('draft', EventStatus::Draft->value)
                ->getQuery()
                ->getOneOrNullResult();
        } finally {
            if ($filtered) {
                $filters->enable('soft_delete');
            }
        }
    }

    /** The guests whose link someone said reached the wrong person, for the hosts' notice (sc-1526). @return list<Guest> */
    public function findFlagged(Event $event): array
    {
        /** @var list<Guest> */
        return $this->createQueryBuilder('g')
            ->where('g.event = :event')
            ->andWhere('g.linkFlagged = true')
            ->andWhere('g.removedAt IS NULL')
            ->setParameter('event', $event->getId(), 'uuid')
            ->orderBy('g.position', 'ASC')
            ->getQuery()
            ->getResult();
    }

    /** Past a guest in the list's order, by where they stood: a page read after them is not moved by a guest added or removed before it. */
    private function after(QueryBuilder $query, ?Guest $after): QueryBuilder
    {
        return null === $after ? $query : $query
            ->andWhere('g.position > :position OR (g.position = :position AND g.id > :after)')
            ->setParameter('position', $after->getPosition())
            ->setParameter('after', $after->getId(), 'uuid');
    }

    /**
     * The names on the lists of these events of one organisation, every event of it for null: hosts and companions still on a list and not erased, for the assistant to swap for references (sc-3984).
     *
     * @param list<Uuid>|null $eventIds
     *
     * @return list<array{id: Uuid, eventId: Uuid, fullName: string, greetAs: ?string}>
     */
    public function findNamesOnListsIn(Uuid $organisationId, ?array $eventIds): array
    {
        if ([] === $eventIds) {
            return [];
        }

        $query = $this->createQueryBuilder('g')
            ->select('g.id AS id', 'IDENTITY(g.event) AS eventId', 'g.fullName AS fullName', 'g.greetAs AS greetAs')
            ->join('g.event', 'e')
            ->where('e.organisation = :organisation')
            ->andWhere('g.removedAt IS NULL')
            ->andWhere('g.erasedAt IS NULL')
            ->andWhere('g.fullName IS NOT NULL')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->orderBy('g.position', 'ASC')
            ->addOrderBy('g.id', 'ASC');

        if (null !== $eventIds) {
            $query->andWhere('g.event IN (:events)')->setParameter('events', NameSearch::ids($eventIds));
        }

        $uuid = static fn (mixed $id): Uuid => $id instanceof Uuid ? $id : Uuid::fromString(Type\string()->coerce($id));

        return Vec\map(
            Type\vec(Type\shape(['id' => Type\mixed(), 'eventId' => Type\mixed(), 'fullName' => Type\string(), 'greetAs' => Type\nullable(Type\string())]))->coerce($query->getQuery()->getArrayResult()),
            static fn (array $row): array => ['id' => $uuid($row['id']), 'eventId' => $uuid($row['eventId']), 'fullName' => $row['fullName'], 'greetAs' => $row['greetAs']],
        );
    }

    private function onList(Event $event): QueryBuilder
    {
        return $this->createQueryBuilder('g')
            ->where('g.event = :event')
            ->andWhere('g.removedAt IS NULL')
            ->setParameter('event', $event->getId(), 'uuid')
            ->orderBy('g.position', 'ASC')
            ->addOrderBy('g.id', 'ASC');
    }
}
