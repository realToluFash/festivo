<?php

declare(strict_types=1);

namespace App\Domain\Billing\Support\Command;

use App\Domain\Billing\Support\SupportOverrides;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:support-overrides:record-lapsed', description: 'Put each support override that reached its date in the Audit log, once (sc-169216)')]
final readonly class RecordLapsedOverridesCommand
{
    public function __construct(
        private SupportOverrides $supportOverrides,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Recorded %d overrides that ended on their date.', $this->supportOverrides->recordLapsed()));

        return Command::SUCCESS;
    }
}
