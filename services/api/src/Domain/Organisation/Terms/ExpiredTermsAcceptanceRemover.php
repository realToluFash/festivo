<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Terms;

use App\Deletion\Interfaces\PurgedRowRemoverInterface;
use DateInterval;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psr\Clock\ClockInterface;

/** A purged organisation's acceptance is kept for as long as a claim on the contract can be brought, then removed whole (sc-154600). */
final readonly class ExpiredTermsAcceptanceRemover implements PurgedRowRemoverInterface
{
    /** Limitation Act 1980 s. 5, counted from the purge: UK GDPR Art. 28(3)(g). */
    public const string PERIOD = 'P6Y';

    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    public function remove(): void
    {
        $now = $this->clock->now();

        // Both, or 29 February removes a record a day early: PHP counts back from it to 1 March, PostgreSQL forward from it to 28 February.
        $this->connection->executeStatement(
            <<<'SQL'
                DELETE FROM terms_acceptances
                WHERE  purged_at <= :cutoff
                  AND  purged_at + CAST(:period AS INTERVAL) <= :now
                SQL,
            ['cutoff' => $now->sub(new DateInterval(self::PERIOD)), 'period' => self::PERIOD, 'now' => $now],
            ['cutoff' => Types::DATETIME_IMMUTABLE, 'now' => Types::DATETIME_IMMUTABLE],
        );
    }
}
