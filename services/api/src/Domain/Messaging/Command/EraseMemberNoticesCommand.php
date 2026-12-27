<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Command;

use App\Domain\Messaging\MemberNotices\MemberNoticeEraser;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:erase-member-notices', description: 'Erase the names in stored notices to members, and the delivery records of billing and usage warnings, within 30 days of the send ending (sc-207391)')]
final readonly class EraseMemberNoticesCommand
{
    public function __construct(
        private MemberNoticeEraser $memberNoticeEraser,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Erased %d names and %d delivery records.', $this->memberNoticeEraser->eraseNames(), $this->memberNoticeEraser->eraseDeliveries()));

        return Command::SUCCESS;
    }
}
