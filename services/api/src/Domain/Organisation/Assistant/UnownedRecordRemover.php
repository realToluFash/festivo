<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Assistant;

use App\Deletion\Interfaces\PurgedRowRemoverInterface;
use DateInterval;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Str;
use Psr\Clock\ClockInterface;

/** Removes the assistant's turns and tool calls whole: with their organisation's purge, and after 30 days when they name none (sc-207056). */
final readonly class UnownedRecordRemover implements PurgedRowRemoverInterface
{
    public const string PERIOD = 'P30D';

    private const array TABLES = ['assistant_interactions', 'assistant_tool_calls'];

    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    public function remove(): void
    {
        foreach (self::TABLES as $table) {
            $this->connection->executeStatement(
                Str\format(<<<'SQL'
                    DELETE FROM %s r
                    WHERE  (r.organisation_id IS NULL AND r.occurred_at < :cutoff)
                       OR  (r.organisation_id IS NOT NULL
                            AND NOT EXISTS (SELECT 1 FROM organisations o WHERE o.id = r.organisation_id))
                    SQL, $table),
                ['cutoff' => $this->clock->now()->sub(new DateInterval(self::PERIOD))],
                ['cutoff' => Types::DATETIME_IMMUTABLE],
            );
        }
    }
}
