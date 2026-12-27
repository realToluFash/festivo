<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\ScheduleItem;
use App\Http\Access\Interfaces\EventScopedRepositoryInterface;
use DateTimeZone;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<ScheduleItem> */
final class ScheduleItemRepository extends ServiceEntityRepository implements EventScopedRepositoryInterface
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ScheduleItem::class);
    }

    public function loads(): string
    {
        return ScheduleItem::class;
    }

    public function findOneInEvent(Uuid $eventId, Uuid $id): ?ScheduleItem
    {
        return $this->findOneBy(['event' => $eventId, 'id' => $id]);
    }

    /** @return list<ScheduleItem> by wall-clock start, then in the order Move left those that start together, then in the order they were added */
    public function findOnEvent(Event $event): array
    {
        return $this->findBy(['event' => $event], ['startsAt' => 'ASC', 'tieOrder' => 'ASC', 'id' => 'ASC']);
    }

    public function findOneByCourse(MenuCourse $course): ?ScheduleItem
    {
        return $this->findOneBy(['course' => $course]);
    }

    public function countOnEvent(Event $event): int
    {
        return $this->count(['event' => $event]);
    }

    /**
     * @param list<Uuid>|null $within null for every event in the organisation
     *
     * @return list<array{event: Event, items: int}> the organisation's events with an item that start before this one, newest start first
     */
    public function eventsWithItemsBefore(Event $event, ?array $within): array
    {
        if ([] === $within) {
            return [];
        }

        $query = $this->getEntityManager()->createQueryBuilder()
            ->select('e AS event, COUNT(i.id) AS items')
            ->from(Event::class, 'e')
            ->join(ScheduleItem::class, 'i', 'WITH', 'i.event = e')
            ->where('e.organisation = :organisation')
            ->andWhere('e.deletedAt IS NULL')
            ->andWhere('e.id <> :event')
            ->andWhere('e.startsAtUtc < :start')
            ->setParameter('organisation', $event->getOrganisation()->getId(), 'uuid')
            ->setParameter('event', $event->getId(), 'uuid')
            ->setParameter('start', $event->getStartsAt()->setTimezone(new DateTimeZone('UTC')), Types::DATETIME_IMMUTABLE)
            ->groupBy('e.id')
            ->orderBy('e.startsAtUtc', 'DESC')
            ->addOrderBy('e.id', 'DESC');

        if (null !== $within) {
            $query->andWhere('e.id IN (:within)')->setParameter('within', NameSearch::ids($within));
        }

        /** @var list<array{event: Event, items: int|string}> $rows */
        $rows = $query->getQuery()->getResult();

        return Vec\map($rows, static fn (array $row): array => ['event' => $row['event'], 'items' => (int) $row['items']]);
    }
}
