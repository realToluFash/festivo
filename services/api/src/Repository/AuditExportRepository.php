<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\AuditExport;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\AuditExportStatus;
use DateInterval;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<AuditExport> */
final class AuditExportRepository extends ServiceEntityRepository
{
    private const int PAGE = 1_000;

    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, AuditExport::class);
    }

    /** How many entries match and, above `$above` and up to `$most`, which: one statement, so both are the same entries. Call it in the transaction that then saves the export `$id` names. */
    public function keepMatching(Uuid $id, AuditFilter $filter, int $above, int $most): int
    {
        [$condition, $parameters, $types] = $filter->condition();
        $connection = $this->getEntityManager()->getConnection();
        $connection->executeStatement('SET CONSTRAINTS fk_audit_export_page_export DEFERRED');

        return Type\int()->coerce($connection->fetchOne(
            Str\format(<<<'SQL'
                WITH matching AS MATERIALIZED (
                    SELECT a.id, a.occurred_at, (ROW_NUMBER() OVER (ORDER BY a.occurred_at DESC, a.id DESC) - 1) / :size AS page
                    FROM   audit_entries a
                    WHERE  %s
                ), counted AS (
                    SELECT COUNT(*) AS entries FROM matching
                ), kept AS (
                    INSERT INTO audit_export_pages (export_id, page, entry_ids)
                    SELECT :export, m.page, jsonb_agg(m.id ORDER BY m.occurred_at DESC, m.id DESC)
                    FROM   matching m
                    CROSS  JOIN counted c
                    WHERE  c.entries > :above
                      AND  c.entries <= :most
                    GROUP  BY m.page
                )
                SELECT entries FROM counted
                SQL, $condition),
            [...$parameters, 'export' => $id, 'size' => self::PAGE, 'above' => $above, 'most' => $most],
            [...$types, 'export' => 'uuid', 'size' => ParameterType::INTEGER, 'above' => ParameterType::INTEGER, 'most' => ParameterType::INTEGER],
        ));
    }

    /** @return ?list<string> the ids of the entries kept on that page, null past the last */
    public function findKept(AuditExport $export, int $page): ?array
    {
        $ids = $this->getEntityManager()->getConnection()->fetchOne(
            'SELECT entry_ids FROM audit_export_pages WHERE export_id = :export AND page = :page',
            ['export' => $export->getId(), 'page' => $page],
            ['export' => 'uuid', 'page' => ParameterType::INTEGER],
        );

        return false === $ids ? null : Json\typed(Type\string()->coerce($ids), Type\vec(Type\string()));
    }

    public function findOneIn(Organisation $organisation, string $id): ?AuditExport
    {
        return Uuid::isValid($id) ? $this->findOneBy(['organisation' => $organisation, 'id' => $id]) : null;
    }

    public function findPreparingFor(Organisation $organisation, User $user): ?AuditExport
    {
        return $this->findOneBy(['organisation' => $organisation, 'askedBy' => $user, 'status' => AuditExportStatus::Preparing], ['askedAt' => 'DESC']);
    }

    /** @return list<AuditExport> exports still preparing whose latest try has not been seen working since `$quietSince`, or that were never tried */
    public function findDue(DateTimeImmutable $quietSince): array
    {
        return $this->createQueryBuilder('e')
            ->where('e.status = :preparing')
            ->andWhere('e.workedAt IS NULL OR e.workedAt <= :quietSince')
            ->setParameter('preparing', AuditExportStatus::Preparing)
            ->setParameter('quietSince', $quietSince, Types::DATETIME_IMMUTABLE)
            ->orderBy('e.askedAt', 'ASC')
            ->getQuery()
            ->getResult();
    }

    /** Counts a try as this one's, once: false when the export is no longer preparing, has had its tries, or another try was working after `$quietSince`. */
    public function claimTry(AuditExport $export, DateTimeImmutable $at, DateTimeImmutable $quietSince): bool
    {
        $claimed = $this->getEntityManager()->getConnection()->executeStatement(
            <<<'SQL'
                UPDATE audit_exports SET attempts = attempts + 1, worked_at = :at, updated_at = :at
                WHERE id = :id AND status = :preparing AND attempts < :most AND (worked_at IS NULL OR worked_at <= :quietSince)
                SQL,
            ['at' => $at, 'id' => $export->getId()->toRfc4122(), 'preparing' => AuditExportStatus::Preparing->value, 'most' => AuditExport::MOST_ATTEMPTS, 'quietSince' => $quietSince],
            ['at' => Types::DATETIME_IMMUTABLE, 'quietSince' => Types::DATETIME_IMMUTABLE],
        );

        if (1 === $claimed) {
            $this->getEntityManager()->refresh($export);
        }

        return 1 === $claimed;
    }

    /** The try numbered `$attempt` is still writing, so no run takes it for stopped. */
    public function working(AuditExport $export, int $attempt, DateTimeImmutable $at): void
    {
        $this->getEntityManager()->getConnection()->executeStatement(
            <<<'SQL'
                UPDATE audit_exports SET worked_at = :at
                WHERE id = :id AND status = :preparing AND attempts = :attempt
                SQL,
            ['at' => $at, 'id' => $export->getId()->toRfc4122(), 'preparing' => AuditExportStatus::Preparing->value, 'attempt' => $attempt],
            ['at' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** Marks it Ready with its file, once: false when it is finished already, or a later try took over, since the prune may delete an earlier try's file at any moment. */
    public function claimReady(AuditExport $export, int $attempt, string $fileKey, DateTimeImmutable $at): bool
    {
        return $this->claimFinish($export, <<<'SQL'
            UPDATE audit_exports SET status = :status, file_key = :key, ready_at = :at, updated_at = :at
            WHERE id = :id AND status = :preparing AND attempts = :attempt
            SQL, AuditExportStatus::Ready, $at, ['key' => $fileKey, 'attempt' => $attempt]);
    }

    /** Read in one statement, so an export turning ready is seen as preparing or as ready and never as neither. */
    public function findHeldFiles(DateTimeImmutable $now): HeldExportFiles
    {
        return HeldExportFiles::fromRows($this->getEntityManager()->getConnection()->fetchAllAssociative(
            <<<'SQL'
                SELECT id, status, attempts, file_key FROM audit_exports
                WHERE status = :preparing OR (status = :ready AND ready_at > :readyAfter)
                SQL,
            ['preparing' => AuditExportStatus::Preparing->value, 'ready' => AuditExportStatus::Ready->value, 'readyAfter' => $now->sub(new DateInterval(AuditExport::LINK_LIFETIME))],
            ['readyAfter' => Types::DATETIME_IMMUTABLE],
        ));
    }

    /** Marks it failed, unless another try finished it first. */
    public function claimFailed(AuditExport $export, DateTimeImmutable $at): bool
    {
        return $this->claimFinish($export, <<<'SQL'
            UPDATE audit_exports SET status = :status, updated_at = :at
            WHERE id = :id AND status = :preparing
            SQL, AuditExportStatus::Failed, $at);
    }

    /** Marks it failed when its last try has stopped: every try had, and none has been seen working since `$quietSince`. */
    public function claimStopped(AuditExport $export, DateTimeImmutable $at, DateTimeImmutable $quietSince): bool
    {
        return $this->claimFinish($export, <<<'SQL'
            UPDATE audit_exports SET status = :status, updated_at = :at
            WHERE id = :id AND status = :preparing AND attempts >= :most AND worked_at <= :quietSince
            SQL, AuditExportStatus::Failed, $at, ['most' => AuditExport::MOST_ATTEMPTS, 'quietSince' => $quietSince], ['quietSince' => Types::DATETIME_IMMUTABLE]);
    }

    /**
     * Finished either way, it no longer needs the entries it kept.
     *
     * @param array<string, int|string|DateTimeImmutable> $more
     * @param array<string, string>                       $moreTypes
     */
    private function claimFinish(AuditExport $export, string $sql, AuditExportStatus $status, DateTimeImmutable $at, array $more = [], array $moreTypes = []): bool
    {
        $claimed = $this->getEntityManager()->getConnection()->transactional(static function (Connection $connection) use ($export, $sql, $status, $at, $more, $moreTypes): int|string {
            $claimed = $connection->executeStatement(
                $sql,
                [...$more, 'status' => $status->value, 'at' => $at, 'id' => $export->getId()->toRfc4122(), 'preparing' => AuditExportStatus::Preparing->value],
                [...$moreTypes, 'at' => Types::DATETIME_IMMUTABLE],
            );

            if (1 === $claimed) {
                $connection->executeStatement('DELETE FROM audit_export_pages WHERE export_id = :id', ['id' => $export->getId()->toRfc4122()]);
            }

            return $claimed;
        });

        $this->getEntityManager()->refresh($export);

        return 1 === $claimed;
    }
}
