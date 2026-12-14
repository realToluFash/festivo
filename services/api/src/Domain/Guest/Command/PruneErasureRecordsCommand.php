<?php

declare(strict_types=1);

namespace App\Domain\Guest\Command;

use App\Domain\Guest\TheirData\ErasureRecords;
use Psl\Str;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Throwable;

/** Run once a day: each entry is kept 40 days (sc-156286). */
#[AsCommand(name: 'app:prune-erasure-records', description: 'Discard each entry in the record of guest erasures once no backup is older than it')]
final readonly class PruneErasureRecordsCommand
{
    public function __construct(
        private ErasureRecords $erasureRecords,
        private LoggerInterface $logger,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        try {
            $discarded = $this->erasureRecords->discardExpired();
        } catch (Throwable $e) {
            $this->logger->error('The record of guest erasures could not be reached; nothing was discarded, and the next run tries again.', ['exception' => $e]);

            return Command::FAILURE;
        }

        $io->writeln(Str\format('Discarded %d recorded guest erasures.', $discarded));

        return Command::SUCCESS;
    }
}
