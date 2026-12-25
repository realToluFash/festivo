<?php

declare(strict_types=1);

namespace App\Domain\Staff\Command;

use App\Domain\Staff\Erasure\StaffingRecords;
use Psl\Str;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Throwable;

/** Run once a day: each entry is kept 40 days (sc-206777). */
#[AsCommand(name: 'app:prune-staffing-records', description: 'Discard each entry in the record of staffing erasures once no backup is older than it')]
final readonly class PruneStaffingRecordsCommand
{
    public function __construct(
        private StaffingRecords $staffingRecords,
        private LoggerInterface $logger,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        try {
            $discarded = $this->staffingRecords->discardExpired();
        } catch (Throwable $e) {
            $this->logger->error('The record of staffing erasures could not be reached; nothing was discarded, and the next run tries again.', ['exception' => $e]);

            return Command::FAILURE;
        }

        $io->writeln(Str\format('Discarded %d recorded staffing erasures.', $discarded));

        return Command::SUCCESS;
    }
}
