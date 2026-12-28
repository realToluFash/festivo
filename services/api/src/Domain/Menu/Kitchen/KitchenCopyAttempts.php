<?php

declare(strict_types=1);

namespace App\Domain\Menu\Kitchen;

use App\Entity\Event;
use App\Entity\KitchenCopy;
use App\Entity\User;
use App\Enum\KeyedAction;
use App\Http\ClosedAttempts;
use App\Repository\KitchenCopyRepository;
use Doctrine\DBAL\Connection;

/** What became of a press of Give final numbers… whose answer its host never had (sc-209019), by the Idempotency-Key it went with. */
final readonly class KitchenCopyAttempts
{
    public function __construct(
        private Connection $connection,
        private ClosedAttempts $closedAttempts,
        private KitchenCopyRepository $kitchenCopyRepository,
    ) {
    }

    public function find(Event $event, User $by, string $key): ?KitchenCopy
    {
        return $this->kitchenCopyRepository->findOneBy(['event' => $event, 'recordedBy' => $by, 'idempotencyKey' => $key]);
    }

    /** The copy the press recorded, or null once it recorded none and no longer can: answering null is what closes it, though its PDF may still be being made. */
    public function settle(Event $event, User $by, string $key): ?KitchenCopy
    {
        return $this->connection->transactional(function () use ($event, $by, $key): ?KitchenCopy {
            $this->closedAttempts->lock(KeyedAction::KitchenCopy, $event, $by, $key);
            $copy = $this->find($event, $by, $key);

            if (null === $copy) {
                $this->closedAttempts->close(KeyedAction::KitchenCopy, $event, $by, $key);
            }

            return $copy;
        });
    }

    /** Inside the transaction that records the copy. */
    public function requireOpen(Event $event, User $by, string $key): void
    {
        $this->closedAttempts->requireOpen(KeyedAction::KitchenCopy, $event, $by, $key);
    }
}
