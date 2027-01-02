<?php

declare(strict_types=1);

namespace App\AI\Command;

use App\AI\SpendChecker;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:assistant-spend:check', description: 'Log a critical line on every run while the assistant\'s spend this UTC day is above both USD 100 and three times the mean of the seven days before (sc-80909)')]
final readonly class CheckAssistantSpendCommand
{
    public function __construct(
        private SpendChecker $spendChecker,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('The assistant has spent USD %.2f today (UTC).', $this->spendChecker->check()));

        return Command::SUCCESS;
    }
}
