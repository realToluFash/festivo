<?php

declare(strict_types=1);

namespace App\AI\Command;

use App\AI\Evaluation\EvaluationSet;
use App\AI\Evaluation\Evaluator;
use App\AI\Evaluation\Report;
use App\AI\Factory\AssistantFactory;
use App\Enum\AssistantContext;
use Psl\File;
use Psl\Filesystem;
use Psl\IO;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\StreamableInputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** Runs a context's evaluation set against Anthropic with the owner's test key, read from standard input; `just assistant-eval` reads the key's file and is the way to run it (sc-3986, sc-5344). */
#[AsCommand(name: 'app:assistant-eval', description: 'Run a context\'s evaluation set against Anthropic and write its report (sc-3986). Never in CI.')]
final readonly class AssistantEvalCommand
{
    public const string REPORTS = 'evaluations/reports';

    public function __construct(
        private Evaluator $evaluator,
        private AssistantFactory $assistantFactory,
        private ClockInterface $clock,
        #[Autowire('%kernel.project_dir%')]
        private string $projectDir,
        #[Autowire('%env(ASSISTANT_EFFORT)%')]
        private string $effort,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        InputInterface $input,
        #[Argument(description: 'The context whose set runs')]
        string $context = '',
        #[Option(description: 'The commit the run ran on, for the report')]
        string $commit = 'unknown',
    ): int {
        if ('' !== (\getenv('CI') ?: '')) {
            return self::refuse($io, 'Evaluation runs never run in CI.');
        }

        $known = AssistantContext::tryFrom($context);

        if (null === $known) {
            return self::refuse($io, Str\format('No context named "%s". The contexts are: %s.', $context, Str\join(Vec\map(AssistantContext::cases(), static fn (AssistantContext $c): string => $c->value), ', ')));
        }

        $stream = $input instanceof StreamableInputInterface ? $input->getStream() : null;
        $key = Str\trim(null === $stream ? IO\input_handle()->readAll() : (string) \stream_get_contents($stream));

        if ('' === $key) {
            return self::refuse($io, 'No assistant test key was given on standard input.');
        }

        $set = EvaluationSet::read($this->projectDir . '/evaluations', $known);
        $assistant = $this->assistantFactory->anthropicWithKey($key);
        $startedAt = $this->clock->now();
        $runs = [];

        foreach ($set->questions as $question) {
            $io->writeln(Str\format('Asking %s…', $question->id));
            $runs[] = $this->evaluator->run($assistant, $known, $question, $set->fixtures[$question->fixture]);
        }

        $report = new Report($known, $assistant->model(), $this->effort, $commit, $startedAt, $runs);
        Filesystem\create_directory($this->projectDir . '/' . self::REPORTS);
        File\write($this->projectDir . '/' . self::REPORTS . '/' . $report->fileName(), $report->markdown(), File\WriteMode::MustCreate);
        $io->writeln('services/api/' . self::REPORTS . '/' . $report->fileName());

        return Command::SUCCESS;
    }

    private static function refuse(SymfonyStyle $io, string $why): int
    {
        $io->getErrorStyle()->writeln($why);

        return Command::FAILURE;
    }
}
