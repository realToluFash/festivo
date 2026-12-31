<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Command;

use App\Domain\Messaging\Conversations\RawReplyEraser;
use App\Domain\Messaging\Exception\MailProviderUnavailable;
use Psl\Str;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:mail:erase-raw-replies', description: "Delete guests' raw replies still held within seven days of their receipt (sc-218916)")]
final readonly class EraseRawRepliesCommand
{
    public function __construct(
        private RawReplyEraser $rawReplyEraser,
        private LoggerInterface $logger,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        try {
            $io->writeln(Str\format('Erased %d raw replies.', $this->rawReplyEraser->eraseDue()));
        } catch (MailProviderUnavailable $failed) {
            $this->logger->error("Guests' raw replies due for deletion are still held: {reason}", ['reason' => $failed->getMessage()]);

            return Command::FAILURE;
        }

        return Command::SUCCESS;
    }
}
