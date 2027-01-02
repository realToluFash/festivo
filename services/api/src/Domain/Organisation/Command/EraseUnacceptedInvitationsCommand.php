<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Command;

use App\Deletion\DeletionRecorder;
use App\Domain\Organisation\Invitations\UnacceptedInvitationEraser;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:erase-unaccepted-invitations', description: 'Erase each team invitation left unanswered, declined or withdrawn, within 30 days (sc-206888)')]
final readonly class EraseUnacceptedInvitationsCommand
{
    public function __construct(
        private UnacceptedInvitationEraser $unacceptedInvitationEraser,
        private DeletionRecorder $deletionRecorder,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $erased = $this->unacceptedInvitationEraser->eraseDue();
        $this->deletionRecorder->sendUnsent();
        $io->writeln(Str\format('Erased %d unaccepted invitations.', $erased));

        return Command::SUCCESS;
    }
}
