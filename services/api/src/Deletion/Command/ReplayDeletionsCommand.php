<?php

declare(strict_types=1);

namespace App\Deletion\Command;

use App\Deletion\DeletionReplay;
use App\Deletion\Exception\EntriesUnreadable;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Run by a restore only, before any prune and before the API serves (deploy/restore.sh), never on a schedule: a prune first would purge something put back since the backup (sc-156088). */
#[AsCommand(name: 'app:replay-deletions', description: 'Delete again whatever a host deleted that a restore brought back, and put back what was put back')]
final readonly class ReplayDeletionsCommand
{
    public function __construct(
        private DeletionReplay $deletionReplay,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        try {
            $replayed = $this->deletionReplay->run();
        } catch (EntriesUnreadable $e) {
            $io->error(Str\format('Nothing was replayed. %s Each must be read and put right by hand before the record of deletions can be replayed.', $e->getMessage()));

            return Command::FAILURE;
        }

        $io->writeln(Str\format('Replayed %d deletions.', $replayed));

        return Command::SUCCESS;
    }
}
