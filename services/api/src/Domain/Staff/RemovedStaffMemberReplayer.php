<?php

declare(strict_types=1);

namespace App\Domain\Staff;

use App\Audit\Auditor;
use App\Deletion\Interfaces\DeletionReplayerInterface;
use App\Deletion\Model\RecordedDeletion;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\RecordedDeletionKind;
use App\Repository\StaffMemberRepository;
use Doctrine\ORM\EntityManagerInterface;

/** Whoever a host took off the roster is off it again, their number gone with them (sc-207430). */
final readonly class RemovedStaffMemberReplayer implements DeletionReplayerInterface
{
    public function __construct(
        private StaffMemberRepository $staffMemberRepository,
        private RosterEntryRemover $rosterEntryRemover,
        private Auditor $auditor,
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function replays(RecordedDeletionKind $kind): bool
    {
        return RecordedDeletionKind::StaffMember === $kind;
    }

    public function replay(RecordedDeletion $deletion): int
    {
        $by = null === $deletion->deletedBy ? null : $this->entityManager->find(User::class, $deletion->deletedBy);
        $replayed = 0;

        foreach ($this->staffMemberRepository->findBy(['id' => $deletion->subjectIds]) as $entry) {
            $this->rosterEntryRemover->remove($entry);
            $this->auditor->record(StaffRoster::REMOVED, 'StaffMember', $entry->getId(), null === $by ? Actor::System : Actor::User, $by?->getId(), $by?->getName(), occurredAt: $deletion->happenedAt);
            ++$replayed;
        }

        return $replayed;
    }
}
