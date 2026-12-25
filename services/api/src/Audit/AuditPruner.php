<?php

declare(strict_types=1);

namespace App\Audit;

use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;
use Doctrine\DBAL\Types\Types;
use Psl\Type;

/** UK GDPR Art. 5(1)(e) on the stored trail, on every plan (sc-206776): the one thing that may delete an entry. */
final readonly class AuditPruner
{
    public const int BATCH_SIZE = 1000;

    public function __construct(
        private Connection $connection,
    ) {
    }

    public function prune(DateTimeImmutable $cutoff, int $batchSize = self::BATCH_SIZE): int
    {
        $deleted = 0;

        do {
            $batch = Type\int()->coerce($this->connection->executeStatement(
                // As an IN (…) subquery the planner may run it once per row, past the limit, and the loop then stops early.
                <<<'SQL'
                    WITH batch AS MATERIALIZED (
                        SELECT id
                        FROM audit_entries
                        WHERE occurred_at < :cutoff
                        LIMIT :batch
                        FOR UPDATE SKIP LOCKED
                    )
                    DELETE FROM audit_entries
                    USING batch
                    WHERE audit_entries.id = batch.id
                    SQL,
                ['cutoff' => $cutoff, 'batch' => $batchSize],
                ['cutoff' => Types::DATETIME_IMMUTABLE, 'batch' => ParameterType::INTEGER],
            ));
            $deleted += $batch;
        } while ($batch === $batchSize);

        return $deleted;
    }
}
