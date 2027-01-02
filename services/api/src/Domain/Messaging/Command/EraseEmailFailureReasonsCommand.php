<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Command;

use App\Domain\Messaging\Mail\EmailFailureReasonEraser;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:erase-email-failure-reasons', description: 'Replace any provider text kept as why a member or account email failed with a fixed reason (sc-217316, sc-220698)')]
final readonly class EraseEmailFailureReasonsCommand
{
    public function __construct(
        private EmailFailureReasonEraser $emailFailureReasonEraser,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Replaced %d failure reasons.', $this->emailFailureReasonEraser->erase()));

        return Command::SUCCESS;
    }
}
