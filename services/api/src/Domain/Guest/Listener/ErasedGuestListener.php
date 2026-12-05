<?php

declare(strict_types=1);

namespace App\Domain\Guest\Listener;

use App\Entity\Guest;
use App\Entity\GuestNeed;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\ORM\Event\OnFlushEventArgs;
use Doctrine\ORM\Events;

/** From the moment an erasure is confirmed nothing of an erased guest's changes (sc-30193): any change to them, through any endpoint, is refused 409 `guest_erased` before it is written. The erasure itself writes by SQL, past this. */
#[AsDoctrineListener(event: Events::onFlush)]
final class ErasedGuestListener
{
    public function onFlush(OnFlushEventArgs $args): void
    {
        $unitOfWork = $args->getObjectManager()->getUnitOfWork();

        foreach ($unitOfWork->getScheduledEntityUpdates() as $entity) {
            if ($entity instanceof Guest && null !== ($unitOfWork->getOriginalEntityData($entity)['erasedAt'] ?? null)) {
                throw self::refused();
            }
        }

        foreach ($unitOfWork->getScheduledEntityInsertions() as $entity) {
            if ($entity instanceof GuestNeed && $entity->getGuest()->isErased()) {
                throw self::refused();
            }
        }
    }

    private static function refused(): ApiException
    {
        return new ApiException(ErrorCode::GuestErased, 'their_data.guest_erased');
    }
}
