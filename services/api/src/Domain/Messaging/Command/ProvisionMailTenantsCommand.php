<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Command;

use App\Domain\Messaging\Mail\MailTenantProvisioner;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:mail:provision-tenants', description: 'Give each organisation without one the SES tenant its guests\' email goes through')]
final readonly class ProvisionMailTenantsCommand
{
    public function __construct(
        private MailTenantProvisioner $mailTenantProvisioner,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $run = $this->mailTenantProvisioner->run();
        $io->writeln(Str\format('%d made, %d failed.', $run['made'], $run['failed']));

        return 0 === $run['failed'] ? Command::SUCCESS : Command::FAILURE;
    }
}
