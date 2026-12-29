<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Command;

use App\Domain\RunOfShow\Card\RunOfShowCardEraser;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Also run by a restore before the API serves, as every erase in the crontab is (deploy/restore.sh). */
#[AsCommand(name: 'app:erase-run-of-show-card-links', description: 'Erase who pressed from the stored run-of-show cards of events whose staffing was already erased (sc-210734)')]
final readonly class EraseRunOfShowCardLinksCommand
{
    public function __construct(
        private RunOfShowCardEraser $runOfShowCardEraser,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Erased who pressed from the stored cards of %d events.', $this->runOfShowCardEraser->eraseAlreadyErased()));

        return Command::SUCCESS;
    }
}
