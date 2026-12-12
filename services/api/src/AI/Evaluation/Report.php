<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use App\AI\Model\Tokens;
use App\Enum\AssistantContext;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

/** One run of a context's set, written to be committed and read: each answer beside its checks, and what the run cost (sc-3986, sc-141594). */
final readonly class Report
{
    /**
     * @param list<QuestionRun> $runs
     * @param list<string>      $notRun the questions the run did not send, and `$stopped` says why
     */
    public function __construct(
        public AssistantContext $context,
        public string $model,
        public string $effort,
        public string $commit,
        public DateTimeImmutable $startedAt,
        public array $runs,
        public ?Price $price = null,
        public array $notRun = [],
        public ?string $stopped = null,
        public bool $cacheProbe = false,
        public ?Ceiling $ceiling = null,
    ) {
    }

    public function fileName(): string
    {
        return Str\format('%s-%s-%s-%s%s.md', $this->context->value, $this->model, $this->effort, $this->startedAt->setTimezone(new DateTimeZone('UTC'))->format('Ymd\THis\Z'), $this->cacheProbe ? '-cache-probe' : '');
    }

    public function usd(): ?float
    {
        return null === $this->price ? null : Math\sum_floats(Vec\map($this->runs, fn (QuestionRun $run): float => $run->usd($this->price) ?? 0.0));
    }

    public function markdown(): string
    {
        $lines = [
            '# Evaluation of the ' . $this->context->value . ' context' . ($this->cacheProbe ? ': one question sent twice, for caching' : ''),
            '',
            '| Context | Prompt version | Model | Effort | Commit | Started (UTC) |',
            '| ------- | -------------- | ----- | ------ | ------ | ------------- |',
            Str\format('| %s | `%s` | %s | %s | `%s` | %s |', $this->context->value, $this->context->promptVersion(), $this->model, $this->effort, $this->commit, $this->startedAt->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z')),
            '',
            null === $this->price
                ? 'No price is known for this model, so the run has no cost.'
                : Str\format('Prices in USD per million tokens, from %s as read on %s: %s.', Price::PAGE, Price::READ_ON, $this->price->label()),
            '',
            match (true) {
                null === $this->ceiling => 'Run with no ceiling.',
                null === $this->ceiling->project => Str\format('Run under a ceiling of USD %.2f.', $this->ceiling->usd),
                default => Str\format('Run under a ceiling of USD %.2f, the first %d questions projected × %s.', $this->ceiling->usd, SetRunner::PROJECTED_AFTER, (string) $this->ceiling->project),
            },
        ];

        foreach ($this->runs as $i => $run) {
            $lines = [...$lines, ...$this->question($i + 1, $run)];
        }

        return Str\join([...$lines, ...$this->totals()], "\n") . "\n";
    }

    /** @return list<string> */
    private function question(int $number, QuestionRun $run): array
    {
        $answer = match (true) {
            Outcome::Refused === $run->outcome => ['> (refused: `stop_reason` was "refusal")'],
            Outcome::Failed === $run->outcome => ['> (failed, no answer: ' . ($run->failure ?? 'unknown') . ')'],
            '' === $run->answer => ['> (no text: the turn ended on a tool call)'],
            default => Vec\map(Str\split($run->answer, "\n"), static fn (string $line): string => Str\trim_right('> ' . $line)),
        };
        $verdict = match ($run->outcome) {
            Outcome::Answered => $run->isRight() ? 'right' : 'wrong',
            Outcome::Refused => 'refused',
            Outcome::Failed => 'failed',
        };

        return [
            '',
            Str\format('## %d. %s', $number, $run->question->id),
            '',
            Str\format('Asked in %s, on the %s fixture: %s', $run->question->locale, $run->question->fixture, $run->question->ask),
            '',
            ...$answer,
            '',
            ...([] === $run->calls ? ['No tool calls.'] : Vec\map($run->calls, static fn (array $call): string => Str\format('- Called `%s` with `%s`', $call['name'], Json\encode($call['args'])))),
            '',
            ...([] === $run->verdicts ? [] : [
                '| Property | Result |',
                '| -------- | ------ |',
                ...Vec\map($run->verdicts, static fn (array $verdict): string => Str\format('| %s | %s |', Str\replace($verdict[0]->label(), '|', '\|'), $verdict[1] ? 'pass' : '**fail**')),
                '',
            ]),
            '| Response | Input | Output | Cache written | Cache read | USD |',
            '| -------- | ----- | ------ | ------------- | ---------- | --- |',
            ...Vec\map_with_key($run->responses, fn (int $i, Tokens $tokens): string => Str\format('| %d | %d | %d | %d | %d | %s |', $i + 1, $tokens->input, $tokens->output, $tokens->cacheCreationInput, $tokens->cacheReadInput, self::dollars($this->price?->usd($tokens)))),
            '',
            Str\format('Verdict: **%s**. Time to an answer: %s.', $verdict, null === $run->seconds ? 'none' : Str\format('%.1f s', $run->seconds)),
        ];
    }

    /** @return list<string> */
    private function totals(): array
    {
        $verdicts = Vec\flat_map($this->runs, static fn (QuestionRun $run): array => $run->verdicts);
        $byCheck = Dict\group_by($verdicts, static fn (array $verdict): string => $verdict[0]->check->value);
        $total = QuestionRun::sum(Vec\flat_map($this->runs, static fn (QuestionRun $run): array => $run->responses));
        $right = Iter\count(Vec\filter($this->runs, static fn (QuestionRun $run): bool => $run->isRight()));
        $answered = Iter\count(Vec\filter($this->runs, static fn (QuestionRun $run): bool => Outcome::Answered === $run->outcome));
        $outcome = fn (Outcome $outcome): int => Iter\count(Vec\filter($this->runs, static fn (QuestionRun $run): bool => $outcome === $run->outcome));
        $usd = $this->usd();
        $seconds = Vec\filter_nulls(Vec\map($this->runs, static fn (QuestionRun $run): ?float => $run->seconds));

        return [
            '',
            '## Passes per property',
            '',
            '| Property | Passed |',
            '| -------- | ------ |',
            ...Vec\map_with_key($byCheck, static fn (string $check, array $all): string => Str\format('| %s | %d of %d |', $check, Iter\count(Vec\filter($all, static fn (array $verdict): bool => $verdict[1])), Iter\count($all))),
            '',
            '## Tokens',
            '',
            Str\format('Input: %d. Output: %d. Cache written: %d. Cache read: %d.', $total->input, $total->output, $total->cacheCreationInput, $total->cacheReadInput),
            '',
            '## Result',
            '',
            '| Asked | Right | Wrong | Refused | Failed | Input | Output | Cache written | Cache read | USD | USD per right | Median time to an answer |',
            '| ----- | ----- | ----- | ------- | ------ | ----- | ------ | ------------- | ---------- | --- | ------------- | ------------------------ |',
            Str\format(
                '| %d | %d | %d | %d | %d | %d | %d | %d | %d | %s | %s | %s |',
                Iter\count($this->runs),
                $right,
                $answered - $right,
                $outcome(Outcome::Refused),
                $outcome(Outcome::Failed),
                $total->input,
                $total->output,
                $total->cacheCreationInput,
                $total->cacheReadInput,
                self::dollars($usd),
                0 === $right ? 'none right' : self::dollars(null === $usd ? null : $usd / $right),
                [] === $seconds ? 'none' : Str\format('%.1f s', self::median($seconds)),
            ),
            ...([] === $this->notRun ? [] : [
                '',
                '## Not run',
                '',
                $this->stopped ?? 'The run stopped.',
                '',
                ...Vec\map($this->notRun, static fn (string $id): string => '- ' . $id),
            ]),
        ];
    }

    private static function dollars(?float $usd): string
    {
        return null === $usd ? 'unpriced' : Str\format('%.4f', $usd);
    }

    /** @param non-empty-list<float> $values */
    private static function median(array $values): float
    {
        $sorted = Vec\sort($values);
        $count = Iter\count($sorted);
        $middle = Math\div($count, 2);

        return 0 === $count % 2 ? ($sorted[$middle - 1] + $sorted[$middle]) / 2 : $sorted[$middle];
    }
}
