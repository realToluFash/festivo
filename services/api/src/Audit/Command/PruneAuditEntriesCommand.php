<?php

declare(strict_types=1);

namespace App\Audit\Command;

use App\Audit\AuditPruner;
use App\Audit\AuditRetention;
use DateTimeZone;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:prune-audit-entries', description: 'Delete each audit trail entry recorded more than 365 days ago (sc-206776)')]
final readonly class PruneAuditEntriesCommand
{
    private const string INSTANT = 'Y-m-d\TH:i:s\Z';

    public function __construct(
        private AuditPruner $auditPruner,
        private ClockInterface $clock,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $startedAt = $this->clock->now()->setTimezone(new DateTimeZone('UTC'));
        $cutoff = AuditRetention::cutoff($startedAt);

        $io->writeln(Str\format(
            'Run started %s, cutoff %s: deleted %d audit entries.',
            $startedAt->format(self::INSTANT),
            $cutoff->format(self::INSTANT),
            $this->auditPruner->prune($cutoff),
        ));

        return Command::SUCCESS;
    }
}
