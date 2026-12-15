<?php

declare(strict_types=1);

namespace App\Domain\Billing\Refund\Command;

use App\Domain\Billing\Refund\UnheardRefunds;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Every 5 minutes, so a refund whose answer from Paddle was lost is settled within 15 of its ask while Paddle can be reached (sc-166197). */
#[AsCommand(name: 'app:billing:settle-refunds', description: 'Settle each refund whose answer from Paddle was lost, 5 minutes or more after it was asked, from the refunds Paddle holds on its payment')]
final readonly class SettleRefundsCommand
{
    public function __construct(
        private UnheardRefunds $unheardRefunds,
        private ClockInterface $clock,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Refunds settled: %d.', $this->unheardRefunds->settle($this->clock->now())));

        return Command::SUCCESS;
    }
}
