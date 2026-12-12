<?php

declare(strict_types=1);

namespace App\Tests\Double;

use Doctrine\ORM\Event\PostFlushEventArgs;
use Psl\Iter;
use Psl\Math;

/** Records the most entities of any one class the entity manager held after a flush, so a test can prove a long write lets go as it goes. */
final class HeldAtFlushListener
{
    public int $most = 0;

    public function postFlush(PostFlushEventArgs $args): void
    {
        foreach ($args->getObjectManager()->getUnitOfWork()->getIdentityMap() as $held) {
            $this->most = Math\maxva($this->most, Iter\count($held));
        }
    }
}
