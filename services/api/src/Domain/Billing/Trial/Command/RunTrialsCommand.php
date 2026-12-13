<?php

declare(strict_types=1);

namespace App\Domain\Billing\Trial\Command;

use App\Domain\Billing\Trial\EnterpriseTrials;
use App\Repository\TrialRepository;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Throwable;

/** Every minute, so a trial ends at the moment it was given until (sc-147457): one that has ended returns its organisation to Free, and one ending within 3 days emails its owners once for that end. */
#[AsCommand(name: 'app:billing:trials', description: 'End Enterprise trials that have run out and email the owners of those ending soon')]
final readonly class RunTrialsCommand
{
    public function __construct(
        private TrialRepository $trialRepository,
        private EnterpriseTrials $enterpriseTrials,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        foreach ($this->trialRepository->findRunning() as $trial) {
            try {
                if ($trial->getEndsAt() <= $this->clock->now()) {
                    $this->enterpriseTrials->end($trial);
                } else {
                    $this->enterpriseTrials->remindIfDue($trial);
                }
            } catch (Throwable $exception) {
                $this->logger->error(Str\format('Billing: the trials run failed on trial %s; the next run tries again.', $trial->getId()->toRfc4122()), ['exception' => $exception]);
            }
        }

        $io->writeln('Trials run.');

        return Command::SUCCESS;
    }
}
