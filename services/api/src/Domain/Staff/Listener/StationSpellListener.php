<?php

declare(strict_types=1);

namespace App\Domain\Staff\Listener;

use App\Entity\StaffMember;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\Event\OnFlushEventArgs;
use Doctrine\ORM\Event\PostFlushEventArgs;
use Doctrine\ORM\Events;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Keeps who was on which station and when (sc-4029), whoever moves them: Stations, Team, Cover or a clock-out. SQL, since a flush cannot run inside a flush. */
#[AsDoctrineListener(event: Events::onFlush)]
#[AsDoctrineListener(event: Events::postFlush)]
final class StationSpellListener
{
    private const array WHERE_THEY_ARE = ['station', 'asWellStation', 'asWellUntil'];

    /** @var list<StaffMember> */
    private array $moved = [];

    public function __construct(private readonly ClockInterface $clock)
    {
    }

    public function onFlush(OnFlushEventArgs $args): void
    {
        $unitOfWork = $args->getObjectManager()->getUnitOfWork();

        foreach ([...$unitOfWork->getScheduledEntityInsertions(), ...$unitOfWork->getScheduledEntityUpdates()] as $entity) {
            if ($entity instanceof StaffMember && Iter\any(Vec\keys($unitOfWork->getEntityChangeSet($entity)), static fn (string $field): bool => Iter\contains(self::WHERE_THEY_ARE, $field))) {
                $this->moved[] = $entity;
            }
        }
    }

    public function postFlush(PostFlushEventArgs $args): void
    {
        $moved = $this->moved;
        $this->moved = [];

        foreach ($moved as $person) {
            $this->keep($args->getObjectManager()->getConnection(), $person, self::stored($this->clock->now()));
        }
    }

    private function keep(Connection $connection, StaffMember $person, string $now): void
    {
        $id = $person->getId()->toRfc4122();
        $until = $person->getAsWellUntil();
        $asWell = $person->getAsWellStation();
        $station = $person->getStation();
        $on = [];

        if (null !== $asWell) {
            $on[$asWell->getId()->toRfc4122()] = null === $until ? null : self::stored($until);
        }

        if (null !== $station) {
            $on[$station->getId()->toRfc4122()] = null;
        }

        $open = $connection->fetchAllKeyValue('SELECT station_id, id FROM station_spells WHERE person_id = :person AND (until IS NULL OR until > :now)', ['person' => $id, 'now' => $now]);

        foreach ($open as $left => $spell) {
            if (!Iter\contains_key($on, $left)) {
                $connection->executeStatement('UPDATE station_spells SET until = :now WHERE id = :id', ['now' => $now, 'id' => $spell]);
            }
        }

        foreach ($on as $place => $ends) {
            if (isset($open[$place])) {
                $connection->executeStatement('UPDATE station_spells SET until = :until WHERE id = :id', ['until' => $ends, 'id' => $open[$place]]);

                continue;
            }

            $connection->executeStatement(
                'INSERT INTO station_spells (id, person_id, station_id, since, until) VALUES (:id, :person, :station, :now, :until)',
                ['id' => Uuid::v7()->toRfc4122(), 'person' => $id, 'station' => $place, 'now' => $now, 'until' => $ends],
            );
        }
    }

    private static function stored(DateTimeImmutable $at): string
    {
        return $at->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s.v');
    }
}
