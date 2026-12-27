<?php

declare(strict_types=1);

namespace App\Domain\Staff\Listener;

use App\Entity\Event;
use App\Entity\Guest;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Event\OnFlushEventArgs;
use Doctrine\ORM\Events;

/** An arrival or a walk-in recorded after who recorded them was erased is kept with nobody named on it (sc-210692). */
#[AsDoctrineListener(event: Events::onFlush)]
final readonly class ErasedDoorAttributionListener
{
    public function onFlush(OnFlushEventArgs $args): void
    {
        $entityManager = $args->getObjectManager();
        $unitOfWork = $entityManager->getUnitOfWork();
        $erased = [];

        foreach ([...$unitOfWork->getScheduledEntityInsertions(), ...$unitOfWork->getScheduledEntityUpdates()] as $written) {
            if (!$written instanceof Guest || !$written->hasDoorAttribution() || !isset($unitOfWork->getEntityChangeSet($written)['arrivedBy'])) {
                continue;
            }

            $event = $written->getEvent();
            $erased[$event->getId()->toRfc4122()] ??= self::isErased($entityManager, $event);

            if ($erased[$event->getId()->toRfc4122()]) {
                $written->clearDoorAttribution();
                $unitOfWork->recomputeSingleEntityChangeSet($entityManager->getClassMetadata(Guest::class), $written);
            }
        }
    }

    /** Read under a lock the eraser's own waits for, since the event in memory may be from before it. */
    private static function isErased(EntityManagerInterface $entityManager, Event $event): bool
    {
        $at = $entityManager->getConnection()->fetchOne('SELECT door_attribution_erased_at FROM events WHERE id = :id FOR KEY SHARE', ['id' => $event->getId()->toRfc4122()]);

        return null !== $at && false !== $at;
    }
}
