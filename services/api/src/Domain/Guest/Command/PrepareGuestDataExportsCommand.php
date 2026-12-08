<?php

declare(strict_types=1);

namespace App\Domain\Guest\Command;

use App\Domain\Guest\TheirData\TheirDataExports;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Run every minute: a guest's export whose try failed or never finished is tried again, and each file used or past its 24 hours is deleted (sc-30193). */
#[AsCommand(name: 'app:guest-data-exports:prepare', description: 'Try again each guest data export still preparing, and delete each file used or past its 24 hours')]
final readonly class PrepareGuestDataExportsCommand
{
    public function __construct(
        private TheirDataExports $theirDataExports,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Tried %d guest data exports.', $this->theirDataExports->prepareDue()));

        return Command::SUCCESS;
    }
}
