<?php

declare(strict_types=1);

namespace App\Domain\Seating\PastedList;

use App\Entity\SeatingListSave;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Psl\Str;
use Psr\Clock\ClockInterface;

final readonly class ListSavePruner
{
    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    public function prune(): int
    {
        return (int) $this->connection->executeStatement('DELETE FROM seating_list_saves WHERE saved_at < :since', ['since' => $this->since()->format('Y-m-d H:i:s')]);
    }

    public function countPrunable(): int
    {
        return (int) $this->connection->fetchOne('SELECT COUNT(*) FROM seating_list_saves WHERE saved_at < :since', ['since' => $this->since()->format('Y-m-d H:i:s')]);
    }

    private function since(): DateTimeImmutable
    {
        return $this->clock->now()->modify(Str\format('-%d hours', SeatingListSave::KEPT_HOURS));
    }
}
