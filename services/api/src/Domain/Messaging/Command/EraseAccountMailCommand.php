<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Command;

use App\Domain\Messaging\AccountMail\AccountMailEraser;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:erase-account-mail', description: 'Erase the stored copy of each account, security and team invitation email within 30 days of its send ending (sc-207053)')]
final readonly class EraseAccountMailCommand
{
    public function __construct(
        private AccountMailEraser $accountMailEraser,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Erased %d account emails.', $this->accountMailEraser->eraseDue()));

        return Command::SUCCESS;
    }
}
