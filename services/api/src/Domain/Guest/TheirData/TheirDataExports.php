<?php

declare(strict_types=1);

namespace App\Domain\Guest\TheirData;

use App\Audit\Auditor;
use App\Deletion\DeletionRecorder;
use App\Domain\Guest\TheirData\Model\CoveredRecord;
use App\Domain\Guest\TheirData\Model\RequestStart;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Organisation\Export\DownloadedArchive;
use App\Domain\Organisation\Export\PreparedFiles;
use App\Entity\GuestDataExport;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\RecordedDeletionKind;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\AfterResponse;
use App\Http\Exception\ApiException;
use App\Repository\GuestDataExportRepository;
use DateInterval;
use DateTimeZone;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Throwable;

/** Export their data (sc-30193): prepared in the background over exactly the records the asker was shown, and downloaded once, within 24 hours, by them alone while they are still an Owner or an Admin. */
final readonly class TheirDataExports
{
    public const string SUBJECT = 'Organisation';

    public const string EXPORTED = 'guest.data_exported';

    public const string DOWNLOADED = 'guest.data_downloaded';

    public const string CONTENT_TYPE = 'application/zip';

    public const string PREFIX = 'guest-data-exports/';

    public function __construct(
        private CoveredRecords $coveredRecords,
        private GuestDataExportRepository $guestDataExportRepository,
        private TheirDataArchive $theirDataArchive,
        private PreparedFiles $preparedFiles,
        private GuestSuppressions $guestSuppressions,
        private MembershipDirectoryInterface $membershipDirectory,
        private DeletionRecorder $deletionRecorder,
        private Auditor $auditor,
        private EntityManagerInterface $entityManager,
        private AfterResponse $afterResponse,
        private LoggerInterface $logger,
        private ClockInterface $clock,
    ) {
    }

    /** A contact is kept as its keyed hash, never the address itself. */
    public function startKey(RequestStart $start): string
    {
        return null !== $start->guestId ? 'guest:' . $start->guestId : 'contact:' . $this->guestSuppressions->hashOf($start->email ?? $start->mobile ?? '');
    }

    public function latestFor(Organisation $organisation, User $by, RequestStart $start): ?GuestDataExport
    {
        return $this->guestDataExportRepository->findLatestFor($organisation, $by, $this->startKey($start));
    }

    /** @param list<string> $shown */
    public function ask(Organisation $organisation, User $by, RequestStart $start, array $shown): GuestDataExport
    {
        $export = $this->entityManager->wrapInTransaction(function () use ($organisation, $by, $start, $shown): GuestDataExport {
            $this->entityManager->lock($organisation, LockMode::PESSIMISTIC_WRITE);
            $records = $this->covered($organisation, $start, $shown);
            $export = new GuestDataExport($organisation, $by, $this->clock->now(), $this->startKey($start), CoveredRecords::ids($records));
            $this->entityManager->persist($export);
            $this->auditor->record(self::EXPORTED, self::SUBJECT, $organisation->getId(), Actor::User, $by->getId(), $by->getName(), self::counted($records));
            $this->entityManager->flush();

            return $export;
        });

        $this->afterResponse->defer(fn () => $this->prepare($export));

        return $export;
    }

    /**
     * @param list<string> $shown
     *
     * @return non-empty-list<CoveredRecord>
     */
    public function covered(Organisation $organisation, RequestStart $start, array $shown): array
    {
        if (null !== $start->guestId && $this->coveredRecords->startGuest($organisation, $start->guestId)->erased) {
            throw new ApiException(ErrorCode::GuestErased, 'their_data.guest_erased');
        }

        $records = $this->coveredRecords->of($organisation, $start);

        if ([] === $records || !CoveredRecords::same($records, $shown)) {
            throw new ApiException(ErrorCode::CoveredRecordsChanged, 'their_data.covered_records_changed');
        }

        return $records;
    }

    public function prepare(GuestDataExport $export): void
    {
        $now = $this->clock->now();

        if (!$this->guestDataExportRepository->claimTry($export, $now, $now->sub(new DateInterval(GuestDataExport::RETRY_AFTER)))) {
            return;
        }

        $attempt = $export->getAttempts();
        $key = Str\format('%s%s/%s-%d.zip', self::PREFIX, $export->getOrganisation()->getId()->toRfc4122(), $export->getId()->toRfc4122(), $attempt);

        try {
            $this->preparedFiles->keepAt($key, self::CONTENT_TYPE, fn (string $path) => $this->theirDataArchive->write($export->getOrganisation(), $export->getRecordIds(), $path));
        } catch (Throwable $e) {
            $this->logger->error('A guest data export failed to prepare.', ['export' => $export->getId()->toRfc4122(), 'attempt' => $attempt, 'exception' => $e::class]);
            $this->guestDataExportRepository->claimFailed($export, $this->clock->now());

            return;
        }

        if (!$this->guestDataExportRepository->claimReady($export, $attempt, $key, $this->clock->now())) {
            $this->preparedFiles->discardUnfinished($key);
        }
    }

    public function prepareDue(): int
    {
        $due = $this->guestDataExportRepository->findDue($this->clock->now()->sub(new DateInterval(GuestDataExport::RETRY_AFTER)));

        foreach ($due as $export) {
            $this->prepare($export);
        }

        $this->discard($this->guestDataExportRepository->endSpent($this->clock->now()));

        return Iter\count($due);
    }

    /** @param list<string> $keys */
    public function discard(array $keys): void
    {
        foreach ($keys as $key) {
            try {
                $this->preparedFiles->discard($key);
            } catch (Throwable $e) {
                $this->logger->error('A guest data export file could not be deleted.', ['key' => $key, 'exception' => $e::class]);
            }
        }
    }

    public function download(Organisation $organisation, string $exportId, User $by): DownloadedArchive
    {
        $export = $this->guestDataExportRepository->findOneIn($organisation, $exportId);
        $manages = $this->membershipDirectory->grantsIn($by, $organisation->getId())?->holds(Permission::OrganisationManage) ?? false;
        $export = $this->preparedFiles->ready($manages ? $export : null, $by);

        if (null !== $export->getDownloadedAt()) {
            throw new ApiException(ErrorCode::ExportUsed, 'their_data.export_used');
        }

        $this->preparedFiles->unexpired($export, 'their_data.export_used');

        if (null !== $export->getEndedAt()) {
            throw new ApiException(ErrorCode::ExportUsed, 'their_data.export_used');
        }

        $file = $this->preparedFiles->fetched($export, 'their_data.export_used');

        $claimed = $this->entityManager->wrapInTransaction(function () use ($organisation, $export, $by): bool {
            $now = $this->clock->now();

            if (!$this->guestDataExportRepository->claimDownload($export, $now)) {
                return false;
            }

            $this->deletionRecorder->deleted(RecordedDeletionKind::GuestDataExport, [$export->getId()], $now, $by->getId());
            $this->auditor->record(self::DOWNLOADED, self::SUBJECT, $organisation->getId(), Actor::User, $by->getId(), $by->getName(), [
                'guestRecords' => [null, Iter\count($export->getRecordIds())],
            ]);

            return true;
        });

        if (!$claimed) {
            throw new ApiException(ErrorCode::ExportUsed, 'their_data.export_used');
        }

        return new DownloadedArchive(Str\format('Their data %s.zip', $export->getAskedAt()->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d')), $file);
    }

    /**
     * @param list<CoveredRecord> $records
     *
     * @return array<string, array{0: null, 1: int}> how many guest records and events, and nothing that names them
     */
    public static function counted(array $records): array
    {
        return [
            'guestRecords' => [null, Iter\count($records)],
            'eventsCovered' => [null, Iter\count(CoveredRecords::events($records))],
        ];
    }
}
