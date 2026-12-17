<?php

declare(strict_types=1);

namespace App\Domain\Guest\Command;

use App\Deletion\Exception\EntriesUnreadable;
use App\Domain\Guest\TheirData\GuestErasures;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Run by a restore only, before the API serves (deploy/restore.sh), never on a schedule: only a restore can bring back a guest the record of erasures names (sc-30193, sc-30204). */
#[AsCommand(name: 'app:replay-guest-erasures', description: 'Erase again every erased guest a restore brought back')]
final readonly class ReplayGuestErasuresCommand
{
    public function __construct(
        private GuestErasures $guestErasures,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        try {
            $replayed = $this->guestErasures->replayKept();
        } catch (EntriesUnreadable $e) {
            $io->error(Str\format('Nothing was replayed. %s Each must be read and put right by hand before the record of guest erasures can be replayed.', $e->getMessage()));

            return Command::FAILURE;
        }

        $io->writeln(Str\format('Replayed %d guest erasures.', $replayed));

        return Command::SUCCESS;
    }
}
