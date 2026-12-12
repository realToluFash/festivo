<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Command;

use App\Repository\SsoAttemptRepository;
use App\Repository\SsoHandoffRepository;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(
    name: 'app:prune-sso-sign-ins',
    description: 'Delete single sign-on attempts and handles that expired unanswered',
)]
final readonly class PruneSsoSignInsCommand
{
    public function __construct(
        private SsoAttemptRepository $ssoAttemptRepository,
        private SsoHandoffRepository $ssoHandoffRepository,
        private ClockInterface $clock,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $now = $this->clock->now();
        $io->writeln(Str\format('Deleted %d expired single sign-on attempts and %d handles.', $this->ssoAttemptRepository->deleteExpired($now), $this->ssoHandoffRepository->deleteExpired($now)));

        return Command::SUCCESS;
    }
}
