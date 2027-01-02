<?php

declare(strict_types=1);

namespace App\AI\Command;

use App\AI\Evaluation\Ceiling;
use App\AI\Evaluation\EvaluationSet;
use App\AI\Evaluation\Question;
use App\AI\Evaluation\Report;
use App\AI\Evaluation\SetRunner;
use App\AI\Exception\CeilingUnkept;
use App\AI\Exception\FloorPlanMissing;
use App\AI\Factory\AssistantFactory;
use App\AI\Model\Setting;
use App\Enum\AssistantContext;
use App\Enum\Effort;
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
        private SetRunner $setRunner,
        private AssistantFactory $assistantFactory,
        private ClockInterface $clock,
        #[Autowire('%kernel.project_dir%')]
        private string $projectDir,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        InputInterface $input,
        #[Argument(description: 'The context whose set runs')]
        string $context = '',
        #[Option(description: 'The commit the run ran on, for the report')]
        string $commit = 'unknown',
        #[Option(description: 'USD this run may spend, the story\'s ceiling less what its earlier runs spent: no request is sent once the tally from each response reaches it')]
        ?float $ceiling = null,
        #[Option(description: 'After the first questions, project the set\'s cost × this factor, and send nothing more when that is over the ceiling')]
        ?float $project = null,
        #[Option(description: 'Send only this question, twice in a row, to see whether the second reads the cache')]
        ?string $twice = null,
        #[Option(description: 'The model to run on, to compare it with the context\'s own (default: the context\'s primary)')]
        ?string $model = null,
        #[Option(description: 'The effort to run at: low, medium, high, xhigh or max (default: the context\'s primary\'s)')]
        ?string $effort = null,
    ): int {
        if ('' !== (\getenv('CI') ?: '')) {
            return self::refuse($io, 'Evaluation runs never run in CI.');
        }

        $known = AssistantContext::tryFrom($context);

        if (null === $known) {
            return self::refuse($io, Str\format('No context named "%s". The contexts are: %s.', $context, Str\join(Vec\map(AssistantContext::cases(), static fn (AssistantContext $c): string => $c->value), ', ')));
        }

        $chosenEffort = null === $effort ? null : Effort::tryFrom($effort);

        if (null !== $effort && null === $chosenEffort) {
            return self::refuse($io, Str\format('No effort named "%s". The efforts are: %s.', $effort, Str\join(Vec\map(Effort::cases(), static fn (Effort $e): string => $e->value), ', ')));
        }

        $primary = Setting::primary($known);
        $setting = new Setting($model ?? $primary->model, $chosenEffort ?? $primary->effort, $primary->timeoutSeconds);

        if (null !== $project && null === $ceiling) {
            return self::refuse($io, 'A projection needs a ceiling to project against: give --ceiling with --project.');
        }

        $stream = $input instanceof StreamableInputInterface ? $input->getStream() : null;
        $key = Str\trim(null === $stream ? IO\input_handle()->readAll() : (string) \stream_get_contents($stream));

        if ('' === $key) {
            return self::refuse($io, 'No assistant test key was given on standard input.');
        }

        $set = EvaluationSet::read($this->projectDir . '/evaluations', $known);
        $assistant = $this->assistantFactory->anthropicWithKey($key);
        $questions = null === $twice ? $set->questions : Vec\filter($set->questions, static fn (Question $question): bool => $question->id === $twice);

        if (null !== $twice) {
            if ([] === $questions) {
                return self::refuse($io, Str\format('No question named "%s" in the %s set.', $twice, $known->value));
            }

            $questions = [$questions[0], $questions[0]];
        }

        $limit = null === $ceiling ? null : new Ceiling($ceiling, $project);
        $startedAt = $this->clock->now();

        try {
            $asked = $this->setRunner->run($assistant, $setting, $known, $questions, $set->fixtures, $limit, $io->writeln(...));
        } catch (CeilingUnkept|FloorPlanMissing $e) {
            return self::refuse($io, $e->getMessage());
        }

        $report = new Report($known, $setting->model, $setting->effort->value, $commit, $startedAt, $asked->runs, $asked->price, $asked->notRun, $asked->stopped, null !== $twice, $limit);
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
