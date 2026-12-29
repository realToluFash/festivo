<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits\Command;

use App\Domain\Billing\Credits\IncludedCredits;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:credits:renew-included', description: 'Lapse each month of included credits that has ended and add each one that has begun, as ledger lines (sc-3932)')]
final readonly class RenewIncludedCreditsCommand
{
    public function __construct(
        private IncludedCredits $includedCredits,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $done = $this->includedCredits->bringUpToDate();
        $io->writeln(Str\format('%d months of included credits lapsed, %d began.', $done['lapsed'], $done['renewed']));

        return Command::SUCCESS;
    }
}
