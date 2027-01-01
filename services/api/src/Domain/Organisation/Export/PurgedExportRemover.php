<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Export;

use App\Deletion\Interfaces\PurgedFileRemoverInterface;
use App\Domain\Guest\TheirData\TheirDataExports;
use App\Domain\Organisation\AuditLog\AuditExports;
use App\Storage\ObjectStore;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Type;
use Psr\Log\LoggerInterface;
use Throwable;

/** Deletes every export file of the organisations a purge takes, listed by prefix because a try that died before its file was recorded left one no row names (sc-156089). */
final readonly class PurgedExportRemover implements PurgedFileRemoverInterface
{
    private const array PREFIXES = [OrganisationExports::PREFIX, AuditExports::PREFIX, TheirDataExports::PREFIX];

    public function __construct(
        private Connection $connection,
        private ObjectStore $objectStore,
        private LoggerInterface $logger,
    ) {
    }

    public function purgedBy(DateTimeImmutable $cutoff): array
    {
        $organisations = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT id FROM organisations WHERE deleted_at <= :cutoff',
            ['cutoff' => $cutoff],
            ['cutoff' => Types::DATETIME_IMMUTABLE],
        ));
        $folders = [];

        foreach ($organisations as $id) {
            foreach (self::PREFIXES as $prefix) {
                $folders[] = $prefix . $id . '/';
            }
        }

        return $folders;
    }

    public function remove(array $keys): void
    {
        foreach ($keys as $folder) {
            try {
                foreach ($this->objectStore->keptUnder($folder) as $key) {
                    $this->objectStore->discardKept($key);
                }
            } catch (Throwable $e) {
                $this->logger->error('A purged organisation\'s export files could not be deleted; app:prune-prepared-exports tries them again.', ['folder' => $folder, 'exception' => $e::class]);
            }
        }
    }
}
