<?php

declare(strict_types=1);

namespace App\Domain\Messaging;

use App\Domain\Messaging\Model\UnreadCount;
use App\Entity\User;
use App\Repository\NotificationItemRepository;
use Doctrine\DBAL\Connection;
use Psl\Type;

/**
 * Every count a bell is sent (sc-21805). The member's lock orders the versions as the counts were read: a count read under a later version sees every write the earlier one saw.
 */
final readonly class UnreadCounter
{
    public function __construct(
        private Connection $connection,
        private NotificationItemRepository $notificationItemRepository,
        private NotificationItemPruner $notificationItemPruner,
    ) {
    }

    public function count(User $user): UnreadCount
    {
        return $this->connection->transactional(function () use ($user): UnreadCount {
            $this->connection->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))', ['key' => 'unread:' . $user->getId()->toRfc4122()]);
            $version = Type\int()->coerce($this->connection->fetchOne("SELECT nextval('notification_unread_versions')"));

            return new UnreadCount($this->notificationItemRepository->countUnreadFor($user, $this->notificationItemPruner->keptSince()), $version);
        });
    }
}
