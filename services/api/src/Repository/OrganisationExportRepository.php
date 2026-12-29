<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Organisation;
use App\Entity\OrganisationExport;
use App\Enum\OrganisationExportStatus;
use DateInterval;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<OrganisationExport> */
final class OrganisationExportRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, OrganisationExport::class);
    }

    public function findLatestIn(Organisation $organisation): ?OrganisationExport
    {
        return $this->findOneBy(['organisation' => $organisation], ['askedAt' => 'DESC', 'id' => 'DESC']);
    }

    /** The newest export that counts toward the daily limit: one that did not fail. */
    public function findLatestCountedIn(Organisation $organisation): ?OrganisationExport
    {
        return $this->createQueryBuilder('e')
            ->where('e.organisation = :organisation')
            ->andWhere('e.status <> :failed')
            ->setParameter('organisation', $organisation)
            ->setParameter('failed', OrganisationExportStatus::Failed)
            ->orderBy('e.askedAt', 'DESC')
            ->addOrderBy('e.id', 'DESC')
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();
    }

    public function findOneIn(Organisation $organisation, string $id): ?OrganisationExport
    {
        return Uuid::isValid($id) ? $this->findOneBy(['organisation' => $organisation, 'id' => $id]) : null;
    }

    /** @return list<OrganisationExport> exports still preparing whose last try is older than `$triedBefore`, or never tried */
    public function findDue(DateTimeImmutable $triedBefore): array
    {
        return $this->createQueryBuilder('e')
            ->where('e.status = :preparing')
            ->andWhere('e.attemptedAt IS NULL OR e.attemptedAt <= :before')
            ->setParameter('preparing', OrganisationExportStatus::Preparing)
            ->setParameter('before', $triedBefore, Types::DATETIME_IMMUTABLE)
            ->orderBy('e.askedAt', 'ASC')
            ->getQuery()
            ->getResult();
    }

    /** Counts a try as this one's, once: false when the export is no longer preparing, another try started after `$triedBefore`, or one holds the row, as a try writing a long table does. */
    public function claimTry(OrganisationExport $export, DateTimeImmutable $at, DateTimeImmutable $triedBefore): bool
    {
        $claimed = $this->getEntityManager()->getConnection()->executeStatement(
            <<<'SQL'
                UPDATE organisation_exports SET attempts = attempts + 1, attempted_at = :at, updated_at = :at
                WHERE id = (
                    SELECT id FROM organisation_exports
                    WHERE id = :id AND status = :preparing AND (attempted_at IS NULL OR attempted_at <= :before)
                    FOR UPDATE SKIP LOCKED
                )
                SQL,
            ['at' => $at, 'id' => $export->getId()->toRfc4122(), 'preparing' => OrganisationExportStatus::Preparing->value, 'before' => $triedBefore],
            ['at' => Types::DATETIME_IMMUTABLE, 'before' => Types::DATETIME_IMMUTABLE],
        );

        if (1 === $claimed) {
            $this->getEntityManager()->refresh($export);
        }

        return 1 === $claimed;
    }

    /** The try numbered `$attempt` is still writing or uploading, so no run takes it for stopped. */
    public function working(OrganisationExport $export, int $attempt, DateTimeImmutable $at): void
    {
        $this->getEntityManager()->getConnection()->executeStatement(
            <<<'SQL'
                UPDATE organisation_exports SET attempted_at = :at
                WHERE id = :id AND status = :preparing AND attempts = :attempt
                SQL,
            ['at' => $at, 'id' => $export->getId()->toRfc4122(), 'preparing' => OrganisationExportStatus::Preparing->value, 'attempt' => $attempt],
            ['at' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** Marks the download used, once: false when another request already did. */
    public function claimDownload(OrganisationExport $export, DateTimeImmutable $at): bool
    {
        $claimed = $this->getEntityManager()->getConnection()->executeStatement(
            <<<'SQL'
                UPDATE organisation_exports SET downloaded_at = :at, updated_at = :at
                WHERE id = :id AND downloaded_at IS NULL
                SQL,
            ['at' => $at, 'id' => $export->getId()->toRfc4122()],
            ['at' => Types::DATETIME_IMMUTABLE],
        );

        if (1 === $claimed) {
            $this->getEntityManager()->refresh($export);
        }

        return 1 === $claimed;
    }

    /**
     * One the backup holds still preparing is finished too, or it would be prepared and emailed a second time.
     *
     * @param non-empty-list<string> $ids
     *
     * @return int how many were not used already
     */
    public function markUsed(array $ids, DateTimeImmutable $at): int
    {
        return Type\int()->coerce($this->getEntityManager()->getConnection()->executeStatement(
            <<<'SQL'
                UPDATE organisation_exports SET status = :ready, downloaded_at = :at, updated_at = :at
                WHERE id IN (:ids) AND status IN (:ready, :preparing) AND downloaded_at IS NULL
                SQL,
            ['at' => $at, 'ids' => $ids, 'ready' => OrganisationExportStatus::Ready->value, 'preparing' => OrganisationExportStatus::Preparing->value],
            ['at' => Types::DATETIME_IMMUTABLE, 'ids' => ArrayParameterType::STRING],
        ));
    }

    /** Marks it Ready with its archive, once: false when it is finished already, or a later try took over, since the prune may delete an earlier try's archive at any moment. */
    public function claimReady(OrganisationExport $export, int $attempt, string $archiveKey, DateTimeImmutable $at): bool
    {
        return $this->claimFinish($export, <<<'SQL'
            UPDATE organisation_exports SET status = :status, archive_key = :key, ready_at = :at, updated_at = :at
            WHERE id = :id AND status = :preparing AND attempts = :attempt
            SQL, OrganisationExportStatus::Ready, $at, ['key' => $archiveKey, 'attempt' => $attempt]);
    }

    /** Read in one statement, so an export turning ready is seen as preparing or as ready and never as neither. */
    public function findHeldFiles(DateTimeImmutable $now): HeldExportFiles
    {
        return HeldExportFiles::fromRows($this->getEntityManager()->getConnection()->fetchAllAssociative(
            <<<'SQL'
                SELECT id, status, attempts, archive_key AS file_key FROM organisation_exports
                WHERE status = :preparing OR (status = :ready AND downloaded_at IS NULL AND ready_at > :readyAfter)
                SQL,
            ['preparing' => OrganisationExportStatus::Preparing->value, 'ready' => OrganisationExportStatus::Ready->value, 'readyAfter' => $now->sub(new DateInterval(OrganisationExport::LINK_LIFETIME))],
            ['readyAfter' => Types::DATETIME_IMMUTABLE],
        ));
    }

    /** Marks it Didn't finish once it has had its tries, unless another try finished it first. */
    public function claimFailed(OrganisationExport $export, DateTimeImmutable $at): bool
    {
        return $export->getAttempts() >= OrganisationExport::MOST_ATTEMPTS
            && $this->claimFinish($export, <<<'SQL'
                UPDATE organisation_exports SET status = :status, updated_at = :at
                WHERE id = :id AND status = :preparing
                SQL, OrganisationExportStatus::Failed, $at);
    }

    /** @param array<string, int|string> $more */
    private function claimFinish(OrganisationExport $export, string $sql, OrganisationExportStatus $status, DateTimeImmutable $at, array $more = []): bool
    {
        $claimed = $this->getEntityManager()->getConnection()->executeStatement(
            $sql,
            [...$more, 'status' => $status->value, 'at' => $at, 'id' => $export->getId()->toRfc4122(), 'preparing' => OrganisationExportStatus::Preparing->value],
            ['at' => Types::DATETIME_IMMUTABLE],
        );

        $this->getEntityManager()->refresh($export);

        return 1 === $claimed;
    }
}
