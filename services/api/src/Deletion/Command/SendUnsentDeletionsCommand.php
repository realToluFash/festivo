<?php

declare(strict_types=1);

namespace App\Deletion\Command;

use App\Deletion\DeletionRecorder;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Run every five minutes, for a deletion the store did not take as it was made (sc-156088). */
#[AsCommand(name: 'app:deletions:send-unsent', description: 'Add each deletion not yet there to the record a restore replays')]
final readonly class SendUnsentDeletionsCommand
{
    public function __construct(
        private DeletionRecorder $deletionRecorder,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Recorded %d deletions.', $this->deletionRecorder->sendUnsent()));

        return Command::SUCCESS;
    }
}
