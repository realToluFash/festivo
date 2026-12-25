<?php

declare(strict_types=1);

namespace App\Domain\Billing\Command;

use App\Domain\Billing\Account\ContactHandover;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:billing:send-contacts', description: 'Tell the payment provider each billing contact it does not have yet')]
final readonly class SendBillingContactsCommand
{
    public function __construct(
        private ContactHandover $contactHandover,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Sent %d billing contacts.', $this->contactHandover->send()));

        return Command::SUCCESS;
    }
}
