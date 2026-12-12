<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\AI\Exception\ToolWrote;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\ORM\Event\OnFlushEventArgs;
use Doctrine\ORM\Events;

/** Fails the flush that would write anything while a tool runs: no tool may save a change, a propose tool included (sc-3985). */
#[AsDoctrineListener(event: Events::onFlush)]
final class ReadOnlyGuard
{
    private bool $reading = false;

    /**
     * @template T
     *
     * @param callable(): T $read
     *
     * @return T
     */
    public function reading(callable $read): mixed
    {
        $this->reading = true;

        try {
            return $read();
        } finally {
            $this->reading = false;
        }
    }

    public function onFlush(OnFlushEventArgs $args): void
    {
        if (!$this->reading) {
            return;
        }

        $unitOfWork = $args->getObjectManager()->getUnitOfWork();

        if ([] !== $unitOfWork->getScheduledEntityInsertions()
            || [] !== $unitOfWork->getScheduledEntityUpdates()
            || [] !== $unitOfWork->getScheduledEntityDeletions()
            || [] !== $unitOfWork->getScheduledCollectionUpdates()
            || [] !== $unitOfWork->getScheduledCollectionDeletions()) {
            throw new ToolWrote('An assistant tool tried to save a change.');
        }
    }
}
