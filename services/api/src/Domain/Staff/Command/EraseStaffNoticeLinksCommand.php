<?php

declare(strict_types=1);

namespace App\Domain\Staff\Command;

use App\Domain\Staff\Erasure\StaffNoticeLinkEraser;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:erase-staff-notice-links', description: 'Erase workers’ account links from the stored staffing notices of events whose staffing is already erased (sc-210718)')]
final readonly class EraseStaffNoticeLinksCommand
{
    public function __construct(
        private StaffNoticeLinkEraser $staffNoticeLinkEraser,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Erased workers’ account links from the staffing notices of %d events.', $this->staffNoticeLinkEraser->eraseLeft()));

        return Command::SUCCESS;
    }
}
