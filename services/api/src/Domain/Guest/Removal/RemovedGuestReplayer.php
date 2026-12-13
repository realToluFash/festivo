<?php

declare(strict_types=1);

namespace App\Domain\Guest\Removal;

use App\Deletion\Interfaces\DeletionReplayerInterface;
use App\Deletion\Model\RecordedDeletion;
use App\Entity\Guest;
use App\Entity\User;
use App\Enum\RecordedDeletionKind;
use App\Repository\GuestRepository;
use Doctrine\ORM\EntityManagerInterface;

/** A guest off the list again with their companions at the original time, so `app:erase-removed-guests` erases them when it would have. */
final readonly class RemovedGuestReplayer implements DeletionReplayerInterface
{
    public function __construct(
        private GuestRepository $guestRepository,
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function replays(RecordedDeletionKind $kind): bool
    {
        return RecordedDeletionKind::Guest === $kind;
    }

    public function replay(RecordedDeletion $deletion): int
    {
        $by = null === $deletion->deletedBy ? null : $this->entityManager->find(User::class, $deletion->deletedBy);
        $replayed = 0;

        // An erased guest takes no change (sc-30193), and has nothing left to take off.
        foreach ($this->guestRepository->findBy(['id' => $deletion->subjectIds, 'host' => null, 'erasedAt' => null]) as $host) {
            if ($deletion->putBack ? $this->putBack($host, $deletion) : $this->remove($host, $deletion, $by)) {
                ++$replayed;
            }
        }

        return $replayed;
    }

    private function remove(Guest $host, RecordedDeletion $deletion, ?User $by): bool
    {
        if ($host->getRemovedAt()?->getTimestamp() === $deletion->happenedAt->getTimestamp()) {
            return false;
        }

        $host->remove($deletion->happenedAt, $by, $deletion->removalId);

        foreach ($this->guestRepository->findCompanionsOf($host) as $companion) {
            $companion->remove($deletion->happenedAt, $by);
        }

        return true;
    }

    private function putBack(Guest $host, RecordedDeletion $deletion): bool
    {
        $was = $host->getRemovedAt();

        if (null === $was || $was > $deletion->happenedAt) {
            return false;
        }

        foreach ([$host, ...$this->guestRepository->findCompanionsOf($host)] as $person) {
            $person->undoRemoval();
        }

        return true;
    }
}
