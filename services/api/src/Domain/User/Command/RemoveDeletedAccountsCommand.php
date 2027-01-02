<?php

declare(strict_types=1);

namespace App\Domain\User\Command;

use App\Deletion\DeletionRecorder;
use App\Domain\User\AccountDeletion\AccountRemover;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:remove-deleted-accounts', description: 'Remove each account whose deletion was accepted')]
final readonly class RemoveDeletedAccountsCommand
{
    public function __construct(
        private AccountRemover $accountRemover,
        private DeletionRecorder $deletionRecorder,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Removed %d accounts.', $this->accountRemover->removeDue()));
        // A command's process ends with no response, which is when a deletion is otherwise recorded.
        $this->deletionRecorder->sendUnsent();

        return Command::SUCCESS;
    }
}
