<?php

declare(strict_types=1);

namespace App\Tests\Double;

use Doctrine\ORM\Event\PostFlushEventArgs;
use Symfony\Component\Uid\Uuid;

/** At the first flush, queues a text for each of these people who has none: a second organiser's press landing after the first press counted who is due, and before it locked them. */
final class TextingBetweenListener
{
    public int $queued = 0;

    /** @param list<string> $staffIds */
    public function __construct(
        private readonly array $staffIds,
    ) {
    }

    public function postFlush(PostFlushEventArgs $args): void
    {
        if ($this->queued > 0) {
            return;
        }

        $connection = $args->getObjectManager()->getConnection();

        foreach ($this->staffIds as $staffId) {
            $this->queued += (int) $connection->executeStatement(
                <<<'SQL'
                    INSERT INTO staff_link_texts (id, staff_member_id, state, queued_at, briefing)
                    SELECT :id, :staff, 'queued', NOW(), true
                    WHERE NOT EXISTS (SELECT 1 FROM staff_link_texts WHERE staff_member_id = :staff)
                    SQL,
                ['id' => Uuid::v7()->toRfc4122(), 'staff' => $staffId],
            );
        }
    }
}
