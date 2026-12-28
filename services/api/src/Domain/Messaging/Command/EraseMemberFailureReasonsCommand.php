<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Command;

use App\Domain\Messaging\MemberNotices\MemberFailureReasonEraser;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:erase-member-failure-reasons', description: 'Replace any provider text kept as why an email to a member failed with a fixed reason (sc-217316)')]
final readonly class EraseMemberFailureReasonsCommand
{
    public function __construct(
        private MemberFailureReasonEraser $memberFailureReasonEraser,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Replaced %d failure reasons.', $this->memberFailureReasonEraser->erase()));

        return Command::SUCCESS;
    }
}
