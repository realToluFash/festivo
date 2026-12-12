<?php

declare(strict_types=1);

namespace App\Tests\Traits;

use Doctrine\DBAL\Connection;
use Psl\Type;

/** @phpstan-require-extends \Symfony\Bundle\FrameworkBundle\Test\KernelTestCase */
trait WatchesDeletedBatches
{
    /**
     * @template T of object
     *
     * @param class-string<T> $id
     *
     * @return T
     */
    abstract protected static function service(string $id): object;

    private static function watchDeletesFrom(string $table): void
    {
        $connection = self::service(Connection::class);
        $connection->executeStatement('CREATE TEMP TABLE deleted_batches (position SERIAL, size INT NOT NULL) ON COMMIT DROP');
        $connection->executeStatement(<<<'SQL'
            CREATE FUNCTION record_deleted_batch() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                INSERT INTO deleted_batches (size) SELECT COUNT(*) FROM gone;
                RETURN NULL;
            END $$
            SQL);
        $connection->executeStatement(
            'CREATE TRIGGER record_deleted_batch AFTER DELETE ON '
            . $table
            . ' REFERENCING OLD TABLE AS gone FOR EACH STATEMENT EXECUTE FUNCTION record_deleted_batch()',
        );
    }

    /** @return list<int> */
    private static function deletedBatches(): array
    {
        return Type\vec(Type\int())->coerce(
            self::service(Connection::class)->fetchFirstColumn('SELECT size FROM deleted_batches ORDER BY position'),
        );
    }

    /** Leaves Postgres the plan it picks by itself on stale statistics: an IN (…) subquery run again for every row. */
    private static function planSubqueriesOncePerRow(): void
    {
        foreach (['hashjoin', 'mergejoin', 'material', 'sort', 'hashagg', 'indexscan', 'bitmapscan'] as $step) {
            self::service(Connection::class)->executeStatement('SET LOCAL enable_' . $step . ' = off');
        }
    }
}
