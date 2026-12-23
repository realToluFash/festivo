<?php

declare(strict_types=1);

namespace App\Domain\Messaging\ChangeNotices;

use App\Domain\Messaging\ChangeNotices\Interfaces\TableChangeNoticesInterface;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\EventStatus;
use Doctrine\DBAL\Connection;
use Psl\Iter;
use Psl\Type;

final readonly class PendingNotices implements TableChangeNoticesInterface
{
    public function __construct(private Connection $connection)
    {
    }

    public function tableShared(Guest $guest, string $table): void
    {
        $this->recordPendingNotice($guest, ChangeLine::TABLES, $table);
    }

    public function tablesUnshared(Event $event): void
    {
        $this->remove($event, ChangeLine::TABLES);
    }

    public function recordPendingNotice(Guest $guest, string $kind, ?string $detail = null): void
    {
        $event = $guest->getEvent();
        $status = $event->getStatus();

        if (!$guest->isInvited() || null !== $guest->getRemovedAt() || !Iter\contains([EventStatus::Live, EventStatus::Paused], $status)) {
            return;
        }

        $this->connection->executeStatement(
            <<<'SQL'
                INSERT INTO guest_pending_notices (event_id, guest_id, kind, detail)
                VALUES (:event, :guest, :kind, :detail)
                ON CONFLICT (event_id, guest_id, kind) DO UPDATE SET detail = EXCLUDED.detail, position = EXCLUDED.position
                SQL,
            ['event' => $event->getId()->toRfc4122(), 'guest' => $guest->getId()->toRfc4122(), 'kind' => $kind, 'detail' => $detail],
        );
    }

    /** @return array<string, list<ChangeLine>> */
    public function byGuest(Event $event, ToldDetails $current): array
    {
        $rows = Type\vec(Type\shape(['guest_id' => Type\string(), 'kind' => Type\string(), 'detail' => Type\nullable(Type\string()), 'position' => Type\int()]))->coerce(
            $this->connection->fetchAllAssociative(
                'SELECT guest_id, kind, detail, position FROM guest_pending_notices WHERE event_id = :event ORDER BY guest_id, kind',
                ['event' => $event->getId()->toRfc4122()],
            ),
        );
        $lines = [];

        foreach ($rows as $row) {
            $lines[$row['guest_id']][] = new ChangeLine($row['kind'], $current, $current, $row['detail'], $row['position']);
        }

        return $lines;
    }

    public function remove(Event $event, ?string $kind = null, ?string $guestId = null): void
    {
        $criteria = ['event_id' => $event->getId()->toRfc4122()];

        if (null !== $kind) {
            $criteria['kind'] = $kind;
        }

        if (null !== $guestId) {
            $criteria['guest_id'] = $guestId;
        }

        $this->connection->delete('guest_pending_notices', $criteria);
    }
}
