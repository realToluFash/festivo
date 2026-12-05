<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\GuestDataExport;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\OrganisationExportStatus;
use DateInterval;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<GuestDataExport> */
final class GuestDataExportRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, GuestDataExport::class);
    }

    /** The newest export this person asked for from where the request started. */
    public function findLatestFor(Organisation $organisation, User $askedBy, string $startKey): ?GuestDataExport
    {
        return $this->findOneBy(['organisation' => $organisation, 'askedBy' => $askedBy, 'startKey' => $startKey], ['askedAt' => 'DESC', 'id' => 'DESC']);
    }

    public function findOneIn(Organisation $organisation, string $id): ?GuestDataExport
    {
        return Uuid::isValid($id) ? $this->findOneBy(['organisation' => $organisation, 'id' => $id]) : null;
    }

    /** @return list<GuestDataExport> exports still preparing whose last try is older than `$triedBefore`, or never tried */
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

    /** @return list<string> the file of each ready export used or past its 24 hours, its export marked ended */
    public function endSpent(DateTimeImmutable $now): array
    {
        return $this->ended(
            'downloaded_at IS NOT NULL OR ready_at <= :readyBefore',
            ['readyBefore' => $now->sub(new DateInterval(GuestDataExport::LINK_LIFETIME))],
            ['readyBefore' => Types::DATETIME_IMMUTABLE],
            $now,
        );
    }

    /**
     * @param list<string> $guestIds
     *
     * @return list<string> the file of each export, Preparing or Ready, that covers one of them, its export marked ended
     */
    public function endCovering(array $guestIds, DateTimeImmutable $now): array
    {
        return [] === $guestIds ? [] : $this->ended(
            'jsonb_exists_any(record_ids, ARRAY[:ids]::text[])',
            ['ids' => $guestIds],
            ['ids' => ArrayParameterType::STRING],
            $now,
        );
    }

    /** Counts a try as this one's, once: false when the export is no longer preparing or another try started after `$triedBefore`. */
    public function claimTry(GuestDataExport $export, DateTimeImmutable $at, DateTimeImmutable $triedBefore): bool
    {
        return $this->claim($export, <<<'SQL'
            UPDATE guest_data_exports SET attempts = attempts + 1, attempted_at = :at, updated_at = :at
            WHERE id = :id AND status = :preparing AND ended_at IS NULL AND (attempted_at IS NULL OR attempted_at <= :before)
            SQL, $at, ['before' => $triedBefore]);
    }

    /** Marks it Ready with its archive, once: false when another try finished it or an erasure ended it. */
    public function claimReady(GuestDataExport $export, string $archiveKey, DateTimeImmutable $at): bool
    {
        return $this->claim($export, <<<'SQL'
            UPDATE guest_data_exports SET status = :ready, archive_key = :key, ready_at = :at, updated_at = :at
            WHERE id = :id AND status = :preparing AND ended_at IS NULL
            SQL, $at, ['key' => $archiveKey, 'ready' => OrganisationExportStatus::Ready->value]);
    }

    /** Marks it Didn't finish once it has had its tries, unless another try finished it first. */
    public function claimFailed(GuestDataExport $export, DateTimeImmutable $at): bool
    {
        return $export->getAttempts() >= GuestDataExport::MOST_ATTEMPTS
            && $this->claim($export, <<<'SQL'
                UPDATE guest_data_exports SET status = :failed, updated_at = :at
                WHERE id = :id AND status = :preparing
                SQL, $at, ['failed' => OrganisationExportStatus::Failed->value]);
    }

    /** Marks the download used, once: false when another request already did, or the export was ended. */
    public function claimDownload(GuestDataExport $export, DateTimeImmutable $at): bool
    {
        return $this->claim($export, <<<'SQL'
            UPDATE guest_data_exports SET downloaded_at = :at, updated_at = :at
            WHERE id = :id AND downloaded_at IS NULL AND ended_at IS NULL
            SQL, $at);
    }

    /**
     * @param array<string, mixed>                     $parameters
     * @param array<string, string|ArrayParameterType> $types
     *
     * @return list<string>
     */
    private function ended(string $where, array $parameters, array $types, DateTimeImmutable $now): array
    {
        $keys = $this->getEntityManager()->getConnection()->fetchFirstColumn(
            <<<SQL
                UPDATE guest_data_exports SET ended_at = :now, updated_at = :now
                WHERE ended_at IS NULL AND status <> :failed AND ({$where})
                RETURNING archive_key
                SQL,
            [...$parameters, 'now' => $now, 'failed' => OrganisationExportStatus::Failed->value],
            [...$types, 'now' => Types::DATETIME_IMMUTABLE],
        );

        return Vec\filter_nulls(Vec\map($keys, Type\nullable(Type\string())->coerce(...)));
    }

    /** @param array<string, mixed> $more */
    private function claim(GuestDataExport $export, string $sql, DateTimeImmutable $at, array $more = []): bool
    {
        $claimed = $this->getEntityManager()->getConnection()->executeStatement(
            $sql,
            ['preparing' => OrganisationExportStatus::Preparing->value, ...$more, 'at' => $at, 'id' => $export->getId()->toRfc4122()],
            ['at' => Types::DATETIME_IMMUTABLE, ...(isset($more['before']) ? ['before' => Types::DATETIME_IMMUTABLE] : [])],
        );

        $this->getEntityManager()->refresh($export);

        return 1 === $claimed;
    }
}
