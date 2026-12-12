<?php

declare(strict_types=1);

namespace App\Domain\Guest\Listener;

use App\Domain\Guest\Reminder\BeforeYouComes;
use App\Entity\Guest;
use App\Enum\GuestReply;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\ORM\Event\OnFlushEventArgs;
use Doctrine\ORM\Event\PostFlushEventArgs;
use Doctrine\ORM\Events;

/** A guest who says Coming, by their page or by the host's hand, after the day's Before you come went gets one of their own (sc-4329). */
#[AsDoctrineListener(event: Events::onFlush)]
#[AsDoctrineListener(event: Events::postFlush)]
final class CameLateListener
{
    /** @var array<string, Guest> */
    private array $coming = [];

    public function __construct(
        private readonly BeforeYouComes $beforeYouComes,
    ) {
    }

    public function onFlush(OnFlushEventArgs $args): void
    {
        $unitOfWork = $args->getObjectManager()->getUnitOfWork();

        foreach ($unitOfWork->getScheduledEntityUpdates() as $entity) {
            $reply = $entity instanceof Guest ? $unitOfWork->getEntityChangeSet($entity)['reply'][1] ?? null : null;

            if ($entity instanceof Guest && (GuestReply::Coming === $reply || GuestReply::Coming->value === $reply)) {
                $this->coming[$entity->getId()->toRfc4122()] = $entity;
            }
        }
    }

    public function postFlush(PostFlushEventArgs $args): void
    {
        $guests = $this->coming;
        $this->coming = [];

        foreach ($guests as $guest) {
            $this->beforeYouComes->cameLate($guest);
        }
    }
}
