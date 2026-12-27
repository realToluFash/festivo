<?php

declare(strict_types=1);

namespace App\Domain\Staff\Command;

use App\Domain\Staff\StaffTextEraser;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:erase-staff-texts', description: 'Erase workers’ mobile numbers from the stored copies of texts to an event’s staff once the roster no longer keeps them (sc-207430)')]
final readonly class EraseStaffTextsCommand
{
    public function __construct(
        private StaffTextEraser $staffTextEraser,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Erased workers’ details from %d stored texts.', $this->staffTextEraser->eraseDue()));

        return Command::SUCCESS;
    }
}
