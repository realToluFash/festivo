<?php

declare(strict_types=1);

namespace App\Domain\Staff;

use App\Domain\Staff\Link\Text\StaffLinkTextWithdrawal;
use App\Domain\Staff\ShiftNotice\ShiftNotices;
use App\Entity\StaffMember;
use App\Repository\ShiftAttendanceRepository;
use App\Repository\StaffRateRepository;
use Doctrine\ORM\EntityManagerInterface;

/** The entry, everything waiting to go to it and its number in stored texts. The caller flushes, and tells whoever is to be told. */
final readonly class RosterEntryRemover
{
    public function __construct(
        private StaffLinkTextWithdrawal $staffLinkTextWithdrawal,
        private ShiftNotices $shiftNotices,
        private StaffTextEraser $staffTextEraser,
        private StaffPlan $staffPlan,
        private StaffRateRepository $staffRateRepository,
        private ShiftAttendanceRepository $shiftAttendanceRepository,
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function remove(StaffMember $entry): void
    {
        $this->staffLinkTextWithdrawal->withdraw($entry);
        $this->shiftNotices->withdraw($entry);
        $this->staffTextEraser->forget($entry);
        $this->staffPlan->release($entry);
        $ownRate = $this->staffRateRepository->findOneBy(['person' => $entry]);

        foreach ($this->shiftAttendanceRepository->findOfPerson($entry) as $attendance) {
            if ($attendance->worked()) {
                $attendance->outliveRemoval($ownRate);
            } else {
                $this->entityManager->remove($attendance);
            }
        }

        $this->entityManager->remove($entry);
    }
}
