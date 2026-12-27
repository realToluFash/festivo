<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\AuditEntry;
use App\Enum\AuditType;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\ParameterType;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Query\ResultSetMappingBuilder;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Str;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<AuditEntry> */
final class AuditEntryRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, AuditEntry::class);
    }

    /** @return list<AuditEntry> newest first */
    public function findLatest(string $subjectType, Uuid $subjectId, string $action, int $limit): array
    {
        return $this->findBy(
            ['subjectType' => $subjectType, 'subjectId' => $subjectId, 'action' => $action],
            ['occurredAt' => 'DESC', 'id' => 'DESC'],
            $limit,
        );
    }

    /**
     * @param ?array{0: DateTimeImmutable, 1: Uuid} $after the last entry of the page before
     *
     * @return list<AuditEntry> newest first
     */
    public function findPage(AuditFilter $filter, ?array $after, int $limit): array
    {
        [$condition, $parameters, $types] = $filter->condition();

        if (null !== $after) {
            $condition .= ' AND (a.occurred_at < :at OR (a.occurred_at = :at AND a.id < :id))';
            $parameters = [...$parameters, 'at' => $after[0], 'id' => $after[1]];
            $types = [...$types, 'at' => Types::DATETIME_IMMUTABLE, 'id' => 'uuid'];
        }

        $entry = new ResultSetMappingBuilder($this->getEntityManager());
        $entry->addRootEntityFromClassMetadata(AuditEntry::class, 'a');
        $query = $this->getEntityManager()->createNativeQuery(Str\format(<<<'SQL'
            SELECT %s
            FROM   audit_entries a
            WHERE  %s
            ORDER  BY a.occurred_at DESC, a.id DESC
            LIMIT  :limit
            SQL, $entry->generateSelectClause(), $condition), $entry)->setParameter('limit', $limit, ParameterType::INTEGER);

        foreach ($parameters as $name => $value) {
            $query->setParameter($name, $value, $types[$name]);
        }

        return Type\vec(Type\instance_of(AuditEntry::class))->coerce($query->getResult());
    }

    /**
     * @param list<string> $ids
     *
     * @return list<AuditEntry> newest first
     */
    public function findNamed(array $ids): array
    {
        return Type\vec(Type\instance_of(AuditEntry::class))->coerce($this->createQueryBuilder('a')
            ->where('a.id IN (:ids)')
            ->setParameter('ids', $ids, ArrayParameterType::STRING)
            ->orderBy('a.occurredAt', 'DESC')
            ->addOrderBy('a.id', 'DESC')
            ->getQuery()
            ->getResult());
    }

    /** @return list<array{id: string, name: string}> each person who did something in the log, under the name they last did it by */
    public function findPeople(AuditFilter $filter): array
    {
        return Type\vec(Type\shape(['id' => Type\string(), 'name' => Type\string()]))->coerce($this->getEntityManager()->getConnection()->fetchAllAssociative(<<<'SQL'
            SELECT DISTINCT ON (actor_id) actor_id::text AS id, COALESCE(actor_label, '') AS name
            FROM   audit_entries
            WHERE  organisation_id = :organisation
              AND  occurred_at >= :since
              AND  actor_type = 'user'
              AND  actor_id IS NOT NULL
              AND  action IN (:actions)
            ORDER  BY actor_id, occurred_at DESC
            SQL, $this->menuParameters($filter), ['actions' => ArrayParameterType::STRING]));
    }

    /** @return list<array{id: string, name: string}> each event the log names, under the name it last had */
    public function findEvents(AuditFilter $filter): array
    {
        return Type\vec(Type\shape(['id' => Type\string(), 'name' => Type\string()]))->coerce($this->getEntityManager()->getConnection()->fetchAllAssociative(<<<'SQL'
            SELECT DISTINCT ON (event_id) event_id::text AS id, COALESCE(event_name, '') AS name
            FROM   audit_entries
            WHERE  organisation_id = :organisation
              AND  occurred_at >= :since
              AND  event_id IS NOT NULL
              AND  action IN (:actions)
            ORDER  BY event_id, occurred_at DESC
            SQL, $this->menuParameters($filter), ['actions' => ArrayParameterType::STRING]));
    }

    /** @return array{organisation: string, since: string, actions: list<string>} */
    private function menuParameters(AuditFilter $filter): array
    {
        return ['organisation' => $filter->organisationId->toRfc4122(), 'since' => $filter->since->format('Y-m-d H:i:s'), 'actions' => AuditType::actions()];
    }
}
