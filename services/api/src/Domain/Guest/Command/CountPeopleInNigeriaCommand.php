<?php

declare(strict_types=1);

namespace App\Domain\Guest\Command;

use App\Domain\Guest\Nigeria\PeopleInNigeria;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:people-in-nigeria:count', description: 'Count the distinct +234 mobiles on guest lists, and log a critical line at 150 or more (sc-150600)')]
final readonly class CountPeopleInNigeriaCommand
{
    public function __construct(
        private PeopleInNigeria $peopleInNigeria,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('People in Nigeria on guest lists: %d.', $this->peopleInNigeria->count()));

        return Command::SUCCESS;
    }
}
