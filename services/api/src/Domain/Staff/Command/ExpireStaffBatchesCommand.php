<?php

declare(strict_types=1);

namespace App\Domain\Staff\Command;

use App\Domain\Staff\Batch\StaffBatchAdder;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:staff-batches:expire', description: 'Delete the keys of people added to a roster together, older than the 24 hours they are kept')]
final readonly class ExpireStaffBatchesCommand
{
    public function __construct(
        private StaffBatchAdder $staffBatchAdder,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Option(description: 'Count what would be deleted, and delete nothing')]
        bool $dryRun = false,
    ): int {
        $io->writeln($dryRun
            ? Str\format('Would delete %d staff batch keys.', $this->staffBatchAdder->countPrunable())
            : Str\format('Deleted %d staff batch keys.', $this->staffBatchAdder->prune()));

        return Command::SUCCESS;
    }
}
