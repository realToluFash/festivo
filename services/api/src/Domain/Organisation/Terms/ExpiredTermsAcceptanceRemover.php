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
        $this->connection->executeStatement(
            'DELETE FROM terms_acceptances WHERE purged_at <= :cutoff',
            ['cutoff' => $this->clock->now()->sub(new DateInterval(self::PERIOD))],
            ['cutoff' => Types::DATETIME_IMMUTABLE],
        );
    }
}
