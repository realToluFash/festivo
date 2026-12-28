<?php

declare(strict_types=1);

namespace App\Domain\Seating\Command;

use App\Domain\Seating\PastedList\ListSavePruner;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:seating-lists:expire', description: 'Delete the keys of guests seated from a list, older than the 24 hours they are kept')]
final readonly class ExpireSeatingListsCommand
{
    public function __construct(
        private ListSavePruner $listSavePruner,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Option(description: 'Count what would be deleted, and delete nothing')]
        bool $dryRun = false,
    ): int {
        $io->writeln($dryRun
            ? Str\format('Would delete %d seating list keys.', $this->listSavePruner->countPrunable())
            : Str\format('Deleted %d seating list keys.', $this->listSavePruner->prune()));

        return Command::SUCCESS;
    }
}
