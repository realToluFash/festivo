<?php

declare(strict_types=1);

namespace App\Domain\Billing\Account\Command;

use App\Domain\Billing\Account\BillingAccountMoves;
use App\Domain\Billing\Credits\IncludedCredits;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:billing:carry-out-moves', description: 'Move each organisation whose renewal has come onto the billing account it joins, or onto one of its own when it pays separately (sc-3944)')]
final readonly class CarryOutMovesCommand
{
    public function __construct(
        private IncludedCredits $includedCredits,
        private BillingAccountMoves $billingAccountMoves,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        // A month that ended lapses where it was, before the organisation and its credits move.
        $this->includedCredits->lapseEnded();
        $io->writeln(Str\format('%d organisations moved billing account.', $this->billingAccountMoves->carryOutDue()));

        return Command::SUCCESS;
    }
}
