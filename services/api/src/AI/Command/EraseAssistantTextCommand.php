<?php

declare(strict_types=1);

namespace App\AI\Command;

use App\AI\InteractionEraser;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:erase-assistant-text', description: 'Erase what was said to and by the assistant 30 days after the turn, a tool call\'s arguments and who the actor was, keeping its counts (sc-127459, sc-79, sc-206829)')]
final readonly class EraseAssistantTextCommand
{
    public function __construct(
        private InteractionEraser $interactionEraser,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Erased the text and actor of %d assistant interactions and tool calls.', $this->interactionEraser->eraseDue()));

        return Command::SUCCESS;
    }
}
