<?php

declare(strict_types=1);

namespace App\Domain\Guest\Removal;

use App\Audit\Auditor;
use App\Deletion\Interfaces\DeletionReplayerInterface;
use App\Deletion\Model\RecordedDeletion;
use App\Domain\Guest\GuestEditor;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\RecordedDeletionKind;
use App\Repository\GuestRepository;
use App\Repository\KitchenCopyRepository;
use Doctrine\ORM\EntityManagerInterface;

/** A companion taken off by editing their guest, gone again for good. One the backup holds as arrived goes too: their arrival was undone before the edit could remove them (sc-156285). */
final readonly class RemovedCompanionReplayer implements DeletionReplayerInterface
{
    public function __construct(
        private GuestRepository $guestRepository,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private KitchenCopyRepository $kitchenCopyRepository,
    ) {
    }

    public function replays(RecordedDeletionKind $kind): bool
    {
        return RecordedDeletionKind::Companion === $kind;
    }

    public function replay(RecordedDeletion $deletion): int
    {
        $by = null === $deletion->deletedBy ? null : $this->entityManager->find(User::class, $deletion->deletedBy);
        $hosts = [];
        $replayed = 0;

        foreach ($this->guestRepository->findBy(['id' => $deletion->subjectIds]) as $companion) {
            $host = $companion->getHost();

            if (null === $host) {
                continue;
            }

            $hosts[$host->getId()->toRfc4122()] = $host;
            $this->entityManager->remove($companion);
            $this->kitchenCopyRepository->forget($companion->getEvent(), [$companion->getId()->toRfc4122()]);
            ++$replayed;
        }

        foreach ($hosts as $host) {
            $this->auditor->record(
                GuestEditor::UPDATED,
                'Guest',
                $host->getId(),
                null === $by ? Actor::System : Actor::User,
                $by?->getId(),
                $by?->getName(),
                ['companions' => [null, null]],
                $deletion->happenedAt,
            );
        }

        return $replayed;
    }
}
