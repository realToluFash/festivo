<?php

declare(strict_types=1);

namespace App\Domain\Staff\Listener;

use App\Doctrine\Interfaces\ServiceAttributionInterface;
use App\Entity\Event;
use App\Entity\PlatesPerTrip;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Event\OnFlushEventArgs;
use Doctrine\ORM\Events;

/** Whatever is written to an event's service after who did it was erased is kept with nobody named on it (sc-207713), and a person's own plates per trip is not kept. */
#[AsDoctrineListener(event: Events::onFlush)]
final readonly class ErasedServiceAttributionListener
{
    public function onFlush(OnFlushEventArgs $args): void
    {
        $entityManager = $args->getObjectManager();
        $unitOfWork = $entityManager->getUnitOfWork();
        $erased = [];

        foreach ([...$unitOfWork->getScheduledEntityInsertions(), ...$unitOfWork->getScheduledEntityUpdates()] as $written) {
            if (!$written instanceof ServiceAttributionInterface && !$written instanceof PlatesPerTrip) {
                continue;
            }

            $event = $written->getEvent();
            $erased[$event->getId()->toRfc4122()] ??= self::isErased($entityManager, $event);

            if (!$erased[$event->getId()->toRfc4122()]) {
                continue;
            }

            if ($written instanceof PlatesPerTrip) {
                $entityManager->remove($written);
                continue;
            }

            $written->clearAttribution();
            $unitOfWork->recomputeSingleEntityChangeSet($entityManager->getClassMetadata($written::class), $written);
        }
    }

    /** Read under a lock the eraser's own waits for, since the event in memory may be from before it. */
    private static function isErased(EntityManagerInterface $entityManager, Event $event): bool
    {
        $at = $entityManager->getConnection()->fetchOne('SELECT service_attribution_erased_at FROM events WHERE id = :id FOR KEY SHARE', ['id' => $event->getId()->toRfc4122()]);

        return null !== $at && false !== $at;
    }
}
