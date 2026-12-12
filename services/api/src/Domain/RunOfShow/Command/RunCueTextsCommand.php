<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Command;

use App\Domain\RunOfShow\Cue\Texts\CueTextRun;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Run every minute, so a text goes within a minute of its cue's expected start less 10 minutes (sc-14611). */
#[AsCommand(name: 'app:cue-texts:run', description: 'Send the texts due before cues, and erase the numbers nothing is left to text for')]
final readonly class RunCueTextsCommand
{
    public function __construct(
        private CueTextRun $cueTextRun,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $done = $this->cueTextRun->run();
        $io->writeln(Str\format('Queued %d texts before cues; erased %d numbers.', $done['sent'], $done['erased']));

        return Command::SUCCESS;
    }
}
