<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Command;

use App\Domain\Guest\TheirData\TheirDataExports;
use App\Domain\Organisation\AuditLog\AuditExports;
use App\Domain\Organisation\Export\Model\PrunedFiles;
use App\Domain\Organisation\Export\OrganisationExports;
use App\Domain\Organisation\Export\PreparedExportPruner;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Run every minute, and by a restore before the API serves, which finds it by its app:prune- name (deploy/restore.sh). */
#[AsCommand(name: 'app:prune-prepared-exports', description: 'Delete each prepared audit log, organisation and guest data export file used, expired or left by a stopped try')]
final readonly class PrunePreparedExportsCommand
{
    public function __construct(
        private PreparedExportPruner $preparedExportPruner,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(self::line('Audit log exports', AuditExports::PREFIX, $this->preparedExportPruner->auditExports()));
        $io->writeln(self::line('Organisation exports', OrganisationExports::PREFIX, $this->preparedExportPruner->organisationExports()));
        $io->writeln(self::line('Guest data exports', TheirDataExports::PREFIX, $this->preparedExportPruner->guestDataExports()));

        return Command::SUCCESS;
    }

    private static function line(string $kind, string $prefix, PrunedFiles $files): string
    {
        return $files->listed
            ? Str\format('%s (%s): deleted %d files, kept %d, refused %d.', $kind, $prefix, $files->deleted, $files->kept, $files->refused)
            : Str\format('%s (%s): not listed, the store did not answer.', $kind, $prefix);
    }
}
