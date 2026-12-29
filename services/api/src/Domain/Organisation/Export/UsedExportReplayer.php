<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Export;

use App\Deletion\Interfaces\DeletionReplayerInterface;
use App\Deletion\Model\RecordedDeletion;
use App\Enum\RecordedDeletionKind;
use App\Repository\GuestDataExportRepository;
use App\Repository\OrganisationExportRepository;

/** An archive downloaded after the backup was taken is used again, so it is neither offered nor kept a second time (sc-209171, sc-218116). */
final readonly class UsedExportReplayer implements DeletionReplayerInterface
{
    public function __construct(
        private OrganisationExportRepository $organisationExportRepository,
        private GuestDataExportRepository $guestDataExportRepository,
    ) {
    }

    public function replays(RecordedDeletionKind $kind): bool
    {
        return RecordedDeletionKind::OrganisationExport === $kind || RecordedDeletionKind::GuestDataExport === $kind;
    }

    public function replay(RecordedDeletion $deletion): int
    {
        return RecordedDeletionKind::GuestDataExport === $deletion->kind
            ? $this->guestDataExportRepository->markUsed($deletion->subjectIds, $deletion->happenedAt)
            : $this->organisationExportRepository->markUsed($deletion->subjectIds, $deletion->happenedAt);
    }
}
