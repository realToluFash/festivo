<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Export;

use App\Domain\Organisation\AuditLog\AuditExports;
use App\Domain\Organisation\Export\Model\PrunedFiles;
use App\Repository\AuditExportRepository;
use App\Repository\HeldExportFiles;
use App\Repository\OrganisationExportRepository;
use App\Storage\ObjectStore;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Throwable;

/** Deletes each prepared audit log and organisation export nobody may download any more, found by listing the store, so one a refused deletion, a stopped try or a restore left behind goes too (sc-209171). */
final readonly class PreparedExportPruner
{
    public function __construct(
        private AuditExportRepository $auditExportRepository,
        private OrganisationExportRepository $organisationExportRepository,
        private ObjectStore $objectStore,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    public function auditExports(): PrunedFiles
    {
        return $this->prune(AuditExports::PREFIX, fn (): HeldExportFiles => $this->auditExportRepository->findHeldFiles($this->clock->now()));
    }

    public function organisationExports(): PrunedFiles
    {
        return $this->prune(OrganisationExports::PREFIX, fn (): HeldExportFiles => $this->organisationExportRepository->findHeldFiles($this->clock->now()));
    }

    /** @param callable(): HeldExportFiles $held */
    private function prune(string $prefix, callable $held): PrunedFiles
    {
        try {
            $keys = $this->objectStore->keptUnder($prefix);
        } catch (Throwable $e) {
            $this->logger->error('The prepared export files could not be listed; the next run tries again.', ['prefix' => $prefix, 'exception' => $e::class]);

            return new PrunedFiles(listed: false);
        }

        // Read after the listing: a file listed before its export was read could otherwise look like nobody's.
        $files = $held();
        $kept = 0;
        $deleted = 0;
        $refused = 0;

        foreach ($keys as $key) {
            if ($files->holds($key)) {
                ++$kept;

                continue;
            }

            try {
                $this->objectStore->discardKept($key);
                ++$deleted;
            } catch (Throwable $e) {
                ++$refused;
                $this->logger->error('A prepared export file could not be deleted; the next run tries again.', ['key' => $key, 'exception' => $e::class]);
            }
        }

        return new PrunedFiles($deleted, $kept, $refused);
    }
}
