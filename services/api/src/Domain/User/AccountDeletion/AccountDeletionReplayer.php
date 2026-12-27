<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use App\Deletion\Interfaces\DeletionReplayerInterface;
use App\Deletion\Model\RecordedDeletion;
use App\Entity\User;
use App\Enum\RecordedDeletionKind;
use Doctrine\ORM\EntityManagerInterface;

/** An account closed or removed after the backup was taken: closed again from the same moment, so its day does not move, or gone again. Nobody is told twice. */
final readonly class AccountDeletionReplayer implements DeletionReplayerInterface
{
    public function __construct(
        private AccountDeleter $accountDeleter,
        private AccountRemover $accountRemover,
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function replays(RecordedDeletionKind $kind): bool
    {
        return RecordedDeletionKind::AccountClosing === $kind || RecordedDeletionKind::Account === $kind;
    }

    public function replay(RecordedDeletion $deletion): int
    {
        $replayed = 0;

        foreach ($deletion->subjectIds as $id) {
            $user = $this->entityManager->find(User::class, $id);

            if (null === $user) {
                continue;
            }

            if (null === $user->getDeletionAcceptedAt()) {
                $this->accountDeleter->closeAgain($user, $deletion->happenedAt);
                ++$replayed;
            }

            if (RecordedDeletionKind::Account === $deletion->kind) {
                $this->accountRemover->erase($user);
                ++$replayed;
            }
        }

        return $replayed;
    }
}
