<?php

declare(strict_types=1);

namespace App\Domain\Guest\Command;

use App\Domain\Guest\TheirData\GuestErasures;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Run every five minutes, and by a restore before the API serves (deploy/restore.sh runs every `app:erase-*` in the crontab): each unfinished erasure tried again, then the record of erasures replayed (sc-30193, sc-30204). */
#[AsCommand(name: 'app:erase-requested-guests', description: 'Finish each guest erasure asked for, and erase again any erased guest a restore brought back')]
final readonly class EraseRequestedGuestsCommand
{
    public function __construct(
        private GuestErasures $guestErasures,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Finished %d guest erasures.', $this->guestErasures->runDue()));

        return Command::SUCCESS;
    }
}
