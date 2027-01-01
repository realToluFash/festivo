<?php

declare(strict_types=1);

namespace App\Deletion;

use App\Deletion\Interfaces\DeletionReplayerInterface;
use App\Deletion\Model\RecordedDeletion;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\DependencyInjection\Attribute\AutowireIterator;

/** A restore's step only (deploy/restore.sh): each thing the record names is left as it stood when the backup was replaced, deleted or put back. */
final readonly class DeletionReplay
{
    /** @param iterable<DeletionReplayerInterface> $deletionReplayers */
    public function __construct(
        private DeletionRecorder $deletionRecorder,
        private DeletionRecords $deletionRecords,
        private EntityManagerInterface $entityManager,
        #[AutowireIterator(DeletionReplayerInterface::TAG)]
        private iterable $deletionReplayers,
    ) {
    }

    public function run(): int
    {
        // First: a deletion the backup holds unsent is later than any entry the record has for the same thing.
        $this->deletionRecorder->sendAll();
        $replayed = 0;
        $filters = $this->entityManager->getFilters();
        $filters->disable('soft_delete');

        try {
            foreach ($this->deletionRecords->latest() as $deletion) {
                $replayed += $this->entityManager->wrapInTransaction(fn (): int => $this->replay($deletion));
                $this->entityManager->clear();
            }
        } finally {
            $filters->enable('soft_delete');
        }

        return $replayed;
    }

    private function replay(RecordedDeletion $deletion): int
    {
        $replayed = 0;

        foreach ($this->deletionReplayers as $replayer) {
            if ($replayer->replays($deletion->kind)) {
                $replayed += $replayer->replay($deletion);
            }
        }

        return $replayed;
    }
}
