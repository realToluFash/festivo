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
    name: 'app:resume-sending',
    description: 'Support: let an organisation\'s messages go again after app:stop-sending; what the stop caught never goes',
)]
final readonly class ResumeSendingCommand
{
    public function __construct(
        private MessagesStopper $messagesStopper,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Argument(description: 'The organisation id')]
        string $organisation,
        #[Option(description: 'The support agent letting them go, as the audit trail records them')]
        string $agent = '',
        #[Option(description: 'Why, as the audit trail records it')]
        string $reason = '',
    ): int {
        try {
            $resumed = $this->messagesStopper->resume($organisation, $agent, $reason);
        } catch (RuntimeException $e) {
            $io->writeln($e->getMessage(), OutputInterface::OUTPUT_RAW);

            return Command::FAILURE;
        }

        $io->writeln(Str\format('Messages from %s can go again.', $resumed->getName()), OutputInterface::OUTPUT_RAW);

        return Command::SUCCESS;
    }
}
