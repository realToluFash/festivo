<?php

declare(strict_types=1);

namespace App\Domain\User\Command;

use App\Domain\User\AccountDeletion\AppleConfirmation;
use App\Domain\User\AccountDeletion\AppleRevoker;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:apple-authorisations:revoke', description: 'Revoke the Apple authorisation of each account being deleted, and forget those of deletions given up')]
final readonly class RevokeAppleAuthorisationsCommand
{
    public function __construct(
        private AppleRevoker $appleRevoker,
        private AppleConfirmation $appleConfirmation,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Revoked %d, forgot %d never used.', $this->appleRevoker->retry(), $this->appleConfirmation->discardExpired()));

        return Command::SUCCESS;
    }
}
