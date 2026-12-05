<?php

declare(strict_types=1);

namespace App\Domain\Guest\TheirData;

use App\Audit\Auditor;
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

    public function __construct(
        private CoveredRecords $coveredRecords,
        private GuestDataExportRepository $guestDataExportRepository,
        private TheirDataArchive $theirDataArchive,
        private PreparedFiles $preparedFiles,
        private GuestSuppressions $guestSuppressions,
        private MembershipDirectoryInterface $membershipDirectory,
        private Auditor $auditor,
        private EntityManagerInterface $entityManager,
        private AfterResponse $afterResponse,
        private LoggerInterface $logger,
        private ClockInterface $clock,
    ) {
    }

    /** Where a request started, as an export keeps it: the guest's id, or the keyed hash of the address or number, never the address itself. */
    public function startKey(RequestStart $start): string
    {
        return null !== $start->guestId ? 'guest:' . $start->guestId : 'contact:' . $this->guestSuppressions->hashOf($start->email ?? $start->mobile ?? '');
    }

    public function latestFor(Organisation $organisation, User $by, RequestStart $start): ?GuestDataExport
    {
        return $this->guestDataExportRepository->findLatestFor($organisation, $by, $this->startKey($start));
    }

    /**
     * Refused 409 `guest_erased` once the guest it starts from is erased, and 409 `covered_records_changed`, with nothing run, when the records covered now are not the ones shown.
     *
     * @param list<string> $shown
     */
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
     * The records a request covers now, checked against those shown.
     *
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

    /** One try, unless another is under way or an erasure ended it: the archive kept, or the try counted and, after the last, Didn't finish. */
    public function prepare(GuestDataExport $export): void
    {
        $now = $this->clock->now();

        if (!$this->guestDataExportRepository->claimTry($export, $now, $now->sub(new DateInterval(GuestDataExport::RETRY_AFTER)))) {
            return;
        }

        $key = Str\format('guest-data-exports/%s/%s-%d.zip', $export->getOrganisation()->getId()->toRfc4122(), $export->getId()->toRfc4122(), $export->getAttempts());

        try {
            $this->preparedFiles->keepAt($key, self::CONTENT_TYPE, fn (string $path) => $this->theirDataArchive->write($export->getOrganisation(), $export->getRecordIds(), $path));
        } catch (Throwable $e) {
            $this->logger->error('A guest data export failed to prepare.', ['export' => $export->getId()->toRfc4122(), 'attempt' => $export->getAttempts(), 'exception' => $e::class]);
            $this->guestDataExportRepository->claimFailed($export, $this->clock->now());

            return;
        }

        if (!$this->guestDataExportRepository->claimReady($export, $key, $this->clock->now())) {
            $this->preparedFiles->discard($key);
        }
    }

    /** Each export still preparing whose last try has had its time tried again, and each file used or past its 24 hours deleted. */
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

    /** The archive, once, for the person who asked while still an Owner or an Admin, within 24 hours of its being ready; anyone else is told it isn't there. */
    public function download(Organisation $organisation, string $exportId, User $by): DownloadedArchive
    {
        $export = $this->guestDataExportRepository->findOneIn($organisation, $exportId);
        $manages = $this->membershipDirectory->grantsIn($by, $organisation->getId())?->holds(Permission::OrganisationManage) ?? false;
        $export = $this->preparedFiles->ready($manages ? $export : null, $by);

        if (null !== $export->getDownloadedAt()) {
            throw new ApiException(ErrorCode::ExportUsed, 'their_data.export_used');
        }

        $this->preparedFiles->unexpired($export, 'their_data.export_used');
        $chunks = $this->preparedFiles->chunks($export);

        if (!$this->guestDataExportRepository->claimDownload($export, $this->clock->now())) {
            throw new ApiException(ErrorCode::ExportUsed, 'their_data.export_used');
        }

        $this->auditor->record(self::DOWNLOADED, self::SUBJECT, $organisation->getId(), Actor::User, $by->getId(), $by->getName(), [
            'guestRecords' => [null, Iter\count($export->getRecordIds())],
        ]);
        $this->entityManager->flush();

        return new DownloadedArchive(Str\format('Their data %s.zip', $export->getAskedAt()->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d')), $chunks);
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
