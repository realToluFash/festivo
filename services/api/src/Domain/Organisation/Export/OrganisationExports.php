<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Export;

use App\Audit\Auditor;
use App\Deletion\DeletionRecorder;
use App\Domain\Organisation\Members\OwnerCheck;
use App\Domain\User\Mail\UserMailer;
use App\Entity\Organisation;
use App\Entity\OrganisationExport;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\RecordedDeletionKind;
use App\Http\AfterResponse;
use App\Http\Exception\ApiException;
use App\Repository\OrganisationExportRepository;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Throwable;

/** Export all data (sc-612): an Owner asks, the archive is prepared in the background, and only they download it, once, within 24 hours. */
final readonly class OrganisationExports
{
    public const string SUBJECT = 'Organisation';

    public const string ASKED = 'organisation.export_asked';

    public const string DOWNLOADED = 'organisation.export_downloaded';

    public const string CONTENT_TYPE = 'application/zip';

    public const string PREFIX = 'organisation-exports/';

    public function __construct(
        private OrganisationExportRepository $organisationExportRepository,
        private OrganisationArchive $organisationArchive,
        private OrganisationExportMailer $organisationExportMailer,
        private OwnerCheck $ownerCheck,
        private PreparedFiles $preparedFiles,
        private DeletionRecorder $deletionRecorder,
        private Auditor $auditor,
        private EntityManagerInterface $entityManager,
        private AfterResponse $afterResponse,
        private UserMailer $userMailer,
        private LoggerInterface $logger,
        private ClockInterface $clock,
    ) {
    }

    /** Refused `owner_required` for anyone but an Owner, and 429 until 24 hours after the last export that did not fail. */
    public function ask(Organisation $organisation, User $by, ?string $asked): OrganisationExport
    {
        $this->ownerCheck->require($organisation, $by, 'organisation.export_owner_required');

        $export = $this->entityManager->wrapInTransaction(function () use ($organisation, $by): OrganisationExport {
            $this->entityManager->lock($organisation, LockMode::PESSIMISTIC_WRITE);
            $now = $this->clock->now();
            $next = $this->organisationExportRepository->findLatestCountedIn($organisation)?->nextAllowedAt();

            if (null !== $next && $next > $now) {
                $locale = $this->userMailer->answeredFormattingLocale();

                throw ApiException::tooManyAttemptsUntil(
                    'limits.organisation_export',
                    $next,
                    fn (DateTimeImmutable $at): string => $this->userMailer->deadline($at, $by, $locale),
                );
            }

            $export = new OrganisationExport($organisation, $by, $now);
            $this->entityManager->persist($export);
            $this->auditor->record(self::ASKED, self::SUBJECT, $organisation->getId(), Actor::User, $by->getId(), $by->getName(), [
                'export' => [null, $export->getId()->toRfc4122()],
            ]);
            $this->entityManager->flush();

            return $export;
        });

        $this->afterResponse->defer(fn () => $this->prepare($export, $asked));

        return $export;
    }

    /** One try, unless another is under way: the archive kept and its asker emailed, or the try counted and, after the last, Didn't finish. */
    public function prepare(OrganisationExport $export, ?string $asked = null): void
    {
        $now = $this->clock->now();

        if (!$this->organisationExportRepository->claimTry($export, $now, $now->sub(new DateInterval(OrganisationExport::RETRY_AFTER)))) {
            return;
        }

        $attempt = $export->getAttempts();

        try {
            $key = Str\format('%s%s/%s-%d.zip', self::PREFIX, $export->getOrganisation()->getId()->toRfc4122(), $export->getId()->toRfc4122(), $attempt);
            $working = fn () => $this->organisationExportRepository->working($export, $attempt, $this->clock->now());
            $this->preparedFiles->keepAt($key, self::CONTENT_TYPE, fn (string $path) => $this->organisationArchive->write($export->getOrganisation(), $path, $working), $working);
        } catch (Throwable $e) {
            $this->logger->error('An organisation export failed to prepare.', ['export' => $export->getId()->toRfc4122(), 'attempt' => $export->getAttempts(), 'exception' => $e::class]);
            $this->organisationExportRepository->claimFailed($export, $this->clock->now());

            return;
        }

        if (!$this->organisationExportRepository->claimReady($export, $attempt, $key, $this->clock->now())) {
            $this->preparedFiles->discardUnfinished($key);

            return;
        }

        try {
            $this->entityManager->getConnection()->transactional(fn () => $this->organisationExportMailer->ready($export, $asked));
        } catch (Throwable $e) {
            $this->logger->error('An organisation export is ready but its email failed.', ['export' => $export->getId()->toRfc4122(), 'exception' => $e::class]);
        }
    }

    /** Each export still preparing whose last try has had its time, tried again. */
    public function prepareDue(): int
    {
        $due = $this->organisationExportRepository->findDue($this->clock->now()->sub(new DateInterval(OrganisationExport::RETRY_AFTER)));

        foreach ($due as $export) {
            $this->prepare($export);
        }

        return Iter\count($due);
    }

    /** The archive, once, for the Owner who asked, within 24 hours of its being ready; anyone else is told it isn't there. */
    public function download(Organisation $organisation, string $exportId, User $by): DownloadedArchive
    {
        $export = $this->organisationExportRepository->findOneIn($organisation, $exportId);
        $export = $this->preparedFiles->asked(null !== $export && $this->ownerCheck->holds($organisation, $by) ? $export : null, $by);

        // Before ready(): a restore may leave a used export with no file key (OrganisationExportRepository::markUsed).
        if (null !== $export->getDownloadedAt()) {
            throw new ApiException(ErrorCode::ExportUsed, 'organisation.export_used');
        }

        $this->preparedFiles->ready($export, $by);
        $this->preparedFiles->unexpired($export, 'organisation.export_expired');
        $file = $this->preparedFiles->fetched($export, 'organisation.export_expired');

        $claimed = $this->entityManager->wrapInTransaction(function () use ($organisation, $export, $by): bool {
            $now = $this->clock->now();

            if (!$this->organisationExportRepository->claimDownload($export, $now)) {
                return false;
            }

            $this->deletionRecorder->deleted(RecordedDeletionKind::OrganisationExport, [$export->getId()], $now, $by->getId());
            $this->auditor->record(self::DOWNLOADED, self::SUBJECT, $organisation->getId(), Actor::User, $by->getId(), $by->getName(), [
                'export' => [null, $export->getId()->toRfc4122()],
            ]);

            return true;
        });

        if (!$claimed) {
            throw new ApiException(ErrorCode::ExportUsed, 'organisation.export_used');
        }

        return new DownloadedArchive(Str\format('%s %s.zip', $organisation->getName(), $export->getAskedAt()->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d')), $file, fn () => $this->discardSent($export));
    }

    /** Only once the archive is sent whole: a download broken off before its end leaves it to app:prune-prepared-exports. */
    private function discardSent(OrganisationExport $export): void
    {
        $key = $export->getFileKey();

        if (null !== $key) {
            $this->preparedFiles->discardUnfinished($key);
        }
    }
}
