<?php

declare(strict_types=1);

namespace App\AI\Command;

use App\AI\Evaluation\EvaluationSet;
use App\AI\Evaluation\Evaluator;
use App\AI\Evaluation\Price;
use App\AI\Evaluation\Question;
use App\AI\Evaluation\Report;
use App\AI\Factory\AssistantFactory;
use App\Enum\AssistantContext;
use Psl\File;
use Psl\Filesystem;
use Psl\IO;
use Psl\Iter;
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

    private const int PROJECTED_AFTER = 5;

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
        #[Option(description: 'USD this run may spend: no request is sent once the tally from each response reaches it')]
        ?float $ceiling = null,
        #[Option(description: 'After the first questions, project the set\'s cost × this factor, and send nothing more when that is over the ceiling')]
        ?float $project = null,
        #[Option(description: 'Send only this question, twice in a row, to see whether the second reads the cache')]
        ?string $twice = null,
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
        $price = Price::of($assistant->model());
        $limit = $ceiling;

        if (null !== $limit && null === $price) {
            return self::refuse($io, Str\format('No price is known for %s, so a ceiling cannot be kept.', $assistant->model()));
        }

        $questions = null === $twice ? $set->questions : Vec\filter($set->questions, static fn (Question $question): bool => $question->id === $twice);

        if (null !== $twice) {
            if ([] === $questions) {
                return self::refuse($io, Str\format('No question named "%s" in the %s set.', $twice, $known->value));
            }

            $questions = [$questions[0], $questions[0]];
        }

        $startedAt = $this->clock->now();
        $runs = [];
        $notRun = [];
        $stopped = null;
        $spent = 0.0;

        foreach ($questions as $question) {
            if (null !== $stopped || (null !== $limit && $spent >= $limit)) {
                $stopped ??= Str\format('The tally from each response reached the ceiling of USD %.2f, so nothing more was sent.', $limit ?? 0.0);
                $notRun[] = $question->id;

                continue;
            }

            $io->writeln(Str\format('Asking %s…', $question->id));
            $run = $this->evaluator->run($assistant, $known, $question, $set->fixtures[$question->fixture]);
            $runs[] = $run;
            $spent += $run->usd($price) ?? 0.0;

            if (null !== $project && null !== $limit && self::PROJECTED_AFTER === Iter\count($runs)) {
                $projection = $spent / self::PROJECTED_AFTER * Iter\count($questions) * $project;
                $io->writeln(Str\format('The first %d questions cost USD %.4f; the projection is USD %.2f.', self::PROJECTED_AFTER, $spent, $projection));

                if ($projection > $limit) {
                    $stopped = Str\format('The first %d questions cost USD %.4f, so the set × %s projects to USD %.2f, over the ceiling of USD %.2f, and nothing more was sent.', self::PROJECTED_AFTER, $spent, (string) $project, $projection, $limit);
                }
            }
        }

        $report = new Report($known, $assistant->model(), $this->effort, $commit, $startedAt, $runs, $price, $notRun, $stopped, null !== $twice);
        Filesystem\create_directory($this->projectDir . '/' . self::REPORTS);
        File\write($this->projectDir . '/' . self::REPORTS . '/' . $report->fileName(), $report->markdown(), File\WriteMode::MustCreate);
        $io->writeln(Str\format('USD %.4f spent.', $report->usd() ?? 0.0));
        $io->writeln('services/api/' . self::REPORTS . '/' . $report->fileName());

        return Command::SUCCESS;
    }

    private static function refuse(SymfonyStyle $io, string $why): int
    {
        $io->getErrorStyle()->writeln($why);

        return Command::FAILURE;
    }
}
