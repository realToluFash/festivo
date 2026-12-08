<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter\Command;

use App\Domain\Billing\Meter\Interfaces\StopsReleasedInterface;
use App\Domain\Billing\Meter\UsageMeter;
use Psl\Iter;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\DependencyInjection\Attribute\AutowireIterator;

#[AsCommand(name: 'app:usage:release-expired', description: 'Release each usage reservation whose message was not handed off within 24 hours, stopping that message, and each handed off 30 days ago with no report (sc-3929, sc-127811)')]
final readonly class ReleaseExpiredReservationsCommand
{
    /** @param iterable<StopsReleasedInterface> $stoppers */
    public function __construct(
        private UsageMeter $usageMeter,
        #[AutowireIterator(StopsReleasedInterface::TAG)]
        private iterable $stoppers,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $released = $this->usageMeter->releaseExpired();

        foreach ($released->stopped as $reservationId) {
            foreach ($this->stoppers as $stopper) {
                $stopper->stopReleased($reservationId);
            }
        }

        $io->writeln(Str\format('Released %d usage reservations whose messages were not handed off within 24 hours; their messages are not sent.', Iter\count($released->stopped)));
        $io->writeln(Str\format('Released %d usage reservations handed off 30 days ago with no report from their channel.', Iter\count($released->unreported)));

        return Command::SUCCESS;
    }
}
