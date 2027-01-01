<?php

declare(strict_types=1);

namespace App\Domain\Guest\Command;

use App\Domain\Guest\GuestAdder;
use App\Domain\Guest\Import\GuestImports;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:guest-imports:expire', description: 'Delete guest import and add keys older than the 24 hours they are kept')]
final readonly class ExpireGuestImportsCommand
{
    public function __construct(
        private GuestImports $guestImports,
        private GuestAdder $guestAdder,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Option(description: 'Count what would be deleted, and delete nothing')]
        bool $dryRun = false,
    ): int {
        if ($dryRun) {
            $io->writeln(Str\format('Would delete %d guest import keys.', $this->guestImports->countPrunable()));
            $io->writeln(Str\format('Would delete %d guest add keys.', $this->guestAdder->countPrunableAddKeys()));

            return Command::SUCCESS;
        }

        $io->writeln(Str\format('Deleted %d guest import keys.', $this->guestImports->prune()));
        $io->writeln(Str\format('Deleted %d guest add keys.', $this->guestAdder->pruneAddKeys()));

        return Command::SUCCESS;
    }
}
