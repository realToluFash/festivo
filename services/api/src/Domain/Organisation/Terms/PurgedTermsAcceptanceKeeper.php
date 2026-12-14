<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Terms;

use App\Deletion\Interfaces\PurgedRecordKeeperInterface;
use App\Enum\DeletedKind;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;

/** A purged organisation's acceptance stays, with the name the organisation had and the date, until `ExpiredTermsAcceptanceRemover` (sc-154600). */
final readonly class PurgedTermsAcceptanceKeeper implements PurgedRecordKeeperInterface
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    public function keep(DeletedKind $kind, array $ids, DateTimeImmutable $purgedAt): void
    {
        if (DeletedKind::Organisation !== $kind) {
            return;
        }

        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE terms_acceptances a
                SET    organisation_name = o.name, purged_at = :purgedAt
                FROM   organisations o
                WHERE  o.id = a.organisation_id
                  AND  o.id IN (:ids)
                SQL,
            ['purgedAt' => $purgedAt, 'ids' => $ids],
            ['purgedAt' => Types::DATETIME_IMMUTABLE, 'ids' => ArrayParameterType::STRING],
        );
    }
}
