<?php

declare(strict_types=1);

namespace App\Deletion\Command;

use App\Deletion\DeletionRecords;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Run once a day: each entry is kept 36 days (sc-156088). */
#[AsCommand(name: 'app:prune-deletion-records', description: 'Discard each entry in the record of deletions once no backup is older than it')]
final readonly class PruneDeletionRecordsCommand
{
    public function __construct(
        private DeletionRecords $deletionRecords,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Discarded %d recorded deletions.', $this->deletionRecords->discardExpired()));

        return Command::SUCCESS;
    }
}
