<?php

declare(strict_types=1);

namespace App\Domain\Staff\Command;

use App\Deletion\Exception\EntriesUnreadable;
use App\Domain\Staff\Erasure\StaffingEraser;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Run by a restore only, before the API serves (deploy/restore.sh), never on a schedule: only a restore can bring back the staffing the record of erasures names (sc-206777, sc-30204). */
#[AsCommand(name: 'app:replay-staffing-erasures', description: 'Erase again all staffing a restore brought back')]
final readonly class ReplayStaffingErasuresCommand
{
    public function __construct(
        private StaffingEraser $staffingEraser,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        try {
            $replayed = $this->staffingEraser->replayKept();
        } catch (EntriesUnreadable $e) {
            $io->error(Str\format('Nothing was replayed. %s Each must be read and put right by hand before the record of staffing erasures can be replayed.', $e->getMessage()));

            return Command::FAILURE;
        }

        $io->writeln(Str\format('Replayed %d staffing erasures.', $replayed));

        return Command::SUCCESS;
    }
}
