<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Command;

use App\Deletion\DeletionRecorder;
use App\Domain\Organisation\Deletion\OrganisationCloser;
use Psl\Str;
use RuntimeException;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(
    name: 'app:close-organisation',
    description: 'Support: close an organisation under clause 7.4 of the Terms, restorable as a deleted one is',
)]
final readonly class CloseOrganisationCommand
{
    public function __construct(
        private OrganisationCloser $organisationCloser,
        private DeletionRecorder $deletionRecorder,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Argument(description: 'The organisation id')]
        string $organisation,
        #[Option(description: 'The support agent closing it, as the audit trail records them')]
        string $agent = '',
        #[Option(description: 'Why, as the audit trail records it')]
        string $reason = '',
        #[Option(description: 'Close it though one of its events is happening now: only for a risk that cannot wait')]
        bool $duringEvent = false,
    ): int {
        try {
            $closed = $this->organisationCloser->close($organisation, $agent, $reason, $duringEvent);
        } catch (RuntimeException $e) {
            // Raw, not error(): its block wraps a long event name over several lines.
            $io->writeln($e->getMessage(), OutputInterface::OUTPUT_RAW);

            return Command::FAILURE;
        }

        $this->deletionRecorder->sendUnsent();
        $io->success(Str\format('Closed %s.', $closed->getName()));

        return Command::SUCCESS;
    }
}
