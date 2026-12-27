<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Command;

use App\Domain\Organisation\MessagesStop\MessagesStopper;
use Psl\Str;
use RuntimeException;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(
    name: 'app:stop-sending',
    description: 'Support: stop an organisation\'s messages to guests, staff and clients under clause 7.4 of the Terms, without closing it',
)]
final readonly class StopSendingCommand
{
    public function __construct(
        private MessagesStopper $messagesStopper,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Argument(description: 'The organisation id')]
        string $organisation,
        #[Option(description: 'The support agent stopping them, as the audit trail records them')]
        string $agent = '',
        #[Option(description: 'Why, as the audit trail records it')]
        string $reason = '',
        #[Option(description: 'Only for a risk that cannot wait, never for non-payment (Terms 7.4).')]
        bool $duringEvent = false,
    ): int {
        try {
            $stopped = $this->messagesStopper->stop($organisation, $agent, $reason, $duringEvent);
        } catch (RuntimeException $e) {
            $io->writeln($e->getMessage(), OutputInterface::OUTPUT_RAW);

            return Command::FAILURE;
        }

        $io->writeln(Str\format('Messages from %s are stopped. Tell its owners why, in writing, today (Terms 7.4).', $stopped->getName()), OutputInterface::OUTPUT_RAW);

        return Command::SUCCESS;
    }
}
