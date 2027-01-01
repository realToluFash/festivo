<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\SeatingSection;
use App\Entity\ServiceSectionBehind;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<ServiceSectionBehind> */
final class ServiceSectionBehindRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ServiceSectionBehind::class);
    }

    /** @return DateTimeImmutable when the section, or with none the tables in no section, fell Behind: the one already kept, else $since, kept from now */
    public function keep(Event $event, ?SeatingSection $section, DateTimeImmutable $since): DateTimeImmutable
    {
        $conflict = null === $section ? '(event_id) WHERE section_id IS NULL' : '(section_id)';
        $kept = $this->getEntityManager()->getConnection()->fetchOne(
            <<<SQL
                INSERT INTO service_section_behinds (id, event_id, section_id, since)
                VALUES (:id, :event, :section, :since)
                ON CONFLICT {$conflict} DO UPDATE SET since = service_section_behinds.since
                RETURNING since
                SQL,
            [
                'id' => Uuid::v7()->toRfc4122(),
                'event' => $event->getId()->toRfc4122(),
                'section' => $section?->getId()->toRfc4122(),
                'since' => $since->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s.v'),
            ],
        );

        return new DateTimeImmutable(Type\string()->coerce($kept), new DateTimeZone('UTC'));
    }

    /** @param list<?string> $behind the sections Behind now, null for the tables in no section; every other of the event's is not */
    public function forgetAllBut(Event $event, array $behind): void
    {
        $connection = $this->getEntityManager()->getConnection();
        $eventId = $event->getId()->toRfc4122();
        $sections = Vec\filter_nulls($behind);

        if (!Iter\contains($behind, null)) {
            $connection->executeStatement('DELETE FROM service_section_behinds WHERE event_id = :event AND section_id IS NULL', ['event' => $eventId]);
        }

        if ([] === $sections) {
            $connection->executeStatement('DELETE FROM service_section_behinds WHERE event_id = :event AND section_id IS NOT NULL', ['event' => $eventId]);

            return;
        }

        $connection->executeStatement(
            'DELETE FROM service_section_behinds WHERE event_id = :event AND section_id NOT IN (:behind)',
            ['event' => $eventId, 'behind' => $sections],
            ['behind' => ArrayParameterType::STRING],
        );
    }
}
