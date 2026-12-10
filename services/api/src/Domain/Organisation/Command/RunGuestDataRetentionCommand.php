<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Command;

use App\Domain\Organisation\Retention\GuestDataRetentions;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Run every minute: each guest data run whose instant has come erases what its notice named and notices the next (sc-30194). A run's erasure left unfinished is finished by `app:erase-requested-guests`. */
#[AsCommand(name: 'app:guest-data-retention:run', description: 'Run each guest data run whose instant has come, and notice the next')]
final readonly class RunGuestDataRetentionCommand
{
    public function __construct(
        private GuestDataRetentions $guestDataRetentions,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Ran %d guest data runs.', $this->guestDataRetentions->runDue()));

        return Command::SUCCESS;
    }
}
