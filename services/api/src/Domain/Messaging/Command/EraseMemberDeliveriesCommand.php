<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Command;

use App\Domain\Messaging\MemberNotices\MemberDeliveryEraser;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:erase-member-deliveries', description: 'Erase the delivery records of event updates and guest replies to members within 90 days of each send ending (sc-207432)')]
final readonly class EraseMemberDeliveriesCommand
{
    public function __construct(
        private MemberDeliveryEraser $memberDeliveryEraser,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Erased %d delivery records and %d sends.', $this->memberDeliveryEraser->eraseDeliveries(), $this->memberDeliveryEraser->eraseSends()));

        return Command::SUCCESS;
    }
}
