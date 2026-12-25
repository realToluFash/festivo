<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Entity\Event;
use App\Entity\GuestMessage;
use App\Entity\User;
use App\Enum\KeyedAction;
use App\Http\ClosedAttempts;
use App\Repository\GuestMessageRepository;
use DateInterval;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Psr\Clock\ClockInterface;

/** What became of a send whose answer its host never had (sc-203546), by the Idempotency-Key it went with. */
final readonly class GuestMessageAttempts
{
    /** How long after the press a request may still be on its way: until then, finding no message proves nothing. */
    private const string MAY_STILL_ARRIVE = 'PT2M';

    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
        private ClosedAttempts $closedAttempts,
        private GuestMessageRepository $guestMessageRepository,
    ) {
    }

    public function find(Event $event, User $by, string $key): ?GuestMessage
    {
        return $this->guestMessageRepository->findOneBy(['event' => $event, 'createdBy' => $by, 'idempotencyKey' => $key]);
    }

    /** Whether the attempt was never accepted and no longer can be; answering true is what makes it so. */
    public function close(Event $event, User $by, string $key, DateTimeImmutable $pressedAt): bool
    {
        if ($this->clock->now() < $pressedAt->add(new DateInterval(self::MAY_STILL_ARRIVE))) {
            return false;
        }

        return $this->connection->transactional(function () use ($event, $by, $key): bool {
            $this->closedAttempts->lock(KeyedAction::GuestMessage, $event, $by, $key);

            if (null !== $this->find($event, $by, $key)) {
                return false;
            }

            $this->closedAttempts->close(KeyedAction::GuestMessage, $event, $by, $key);

            return true;
        });
    }

    /** Inside the transaction that writes the message. */
    public function requireOpen(Event $event, User $by, string $key): void
    {
        $this->closedAttempts->requireOpen(KeyedAction::GuestMessage, $event, $by, $key);
    }
}
