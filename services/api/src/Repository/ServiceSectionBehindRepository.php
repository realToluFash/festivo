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
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<ServiceSectionBehind> */
final class ServiceSectionBehindRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ServiceSectionBehind::class);
    }

    /** @return DateTimeImmutable when the section fell Behind: the one already kept, else $since, kept from now */
    public function keep(Event $event, SeatingSection $section, DateTimeImmutable $since): DateTimeImmutable
    {
        $connection = $this->getEntityManager()->getConnection();
        $kept = $connection->fetchOne(
            <<<'SQL'
                INSERT INTO service_section_behinds (id, event_id, section_id, since)
                VALUES (:id, :event, :section, :since)
                ON CONFLICT (section_id) DO UPDATE SET since = service_section_behinds.since
                RETURNING since
                SQL,
            [
                'id' => Uuid::v7()->toRfc4122(),
                'event' => $event->getId()->toRfc4122(),
                'section' => $section->getId()->toRfc4122(),
                'since' => $since->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s.v'),
            ],
        );

        return new DateTimeImmutable(Type\string()->coerce($kept), new DateTimeZone('UTC'));
    }

    /** @param list<string> $behind the sections Behind now; every other section of the event is not */
    public function forgetAllBut(Event $event, array $behind): void
    {
        $connection = $this->getEntityManager()->getConnection();

        if ([] === $behind) {
            $connection->executeStatement('DELETE FROM service_section_behinds WHERE event_id = :event', ['event' => $event->getId()->toRfc4122()]);

            return;
        }

        $connection->executeStatement(
            'DELETE FROM service_section_behinds WHERE event_id = :event AND section_id NOT IN (:behind)',
            ['event' => $event->getId()->toRfc4122(), 'behind' => $behind],
            ['behind' => ArrayParameterType::STRING],
        );
    }
}
