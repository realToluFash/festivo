<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use App\Enum\AssistantContext;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

/** One run of a context's set, written to be committed and read: each answer beside its checks (sc-3986). */
final readonly class Report
{
    /** @param list<QuestionRun> $runs */
    public function __construct(
        public AssistantContext $context,
        public string $model,
        public string $effort,
        public string $commit,
        public DateTimeImmutable $startedAt,
        public array $runs,
    ) {
    }

    public function fileName(): string
    {
        return Str\format('%s-%s-%s-%s.md', $this->context->value, $this->model, $this->effort, $this->startedAt->setTimezone(new DateTimeZone('UTC'))->format('Ymd\THis\Z'));
    }

    public function markdown(): string
    {
        $lines = [
            '# Evaluation of the ' . $this->context->value . ' context',
            '',
            '| Context | Prompt version | Model | Effort | Commit | Started (UTC) |',
            '| ------- | -------------- | ----- | ------ | ------ | ------------- |',
            Str\format('| %s | `%s` | %s | %s | `%s` | %s |', $this->context->value, $this->context->promptVersion(), $this->model, $this->effort, $this->commit, $this->startedAt->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z')),
        ];

        foreach ($this->runs as $i => $run) {
            $lines = [...$lines, ...$this->question($i + 1, $run)];
        }

        return Str\join([...$lines, ...$this->totals()], "\n") . "\n";
    }

    /** @return list<string> */
    private function question(int $number, QuestionRun $run): array
    {
        $answer = '' === $run->answer ? ['> (no text: the turn ended on a tool call)'] : Vec\map(Str\split($run->answer, "\n"), static fn (string $line): string => Str\trim_right('> ' . $line));

        return [
            '',
            Str\format('## %d. %s', $number, $run->question->id),
            '',
            Str\format('Asked in %s: %s', $run->question->locale, $run->question->ask),
            '',
            ...$answer,
            '',
            ...([] === $run->calls ? ['No tool calls.'] : Vec\map($run->calls, static fn (array $call): string => Str\format('- Called `%s` with `%s`', $call['name'], Json\encode($call['args'])))),
            '',
            '| Property | Result |',
            '| -------- | ------ |',
            ...Vec\map($run->verdicts, static fn (array $verdict): string => Str\format('| %s | %s |', Str\replace($verdict[0]->label(), '|', '\|'), $verdict[1] ? 'pass' : '**fail**')),
        ];
    }

    /** @return list<string> */
    private function totals(): array
    {
        $verdicts = Vec\flat_map($this->runs, static fn (QuestionRun $run): array => $run->verdicts);
        $byCheck = Dict\group_by($verdicts, static fn (array $verdict): string => $verdict[0]->check->value);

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
            Str\format('Input: %d. Output: %d.', Math\sum(Vec\map($this->runs, static fn (QuestionRun $run): int => $run->inputTokens)), Math\sum(Vec\map($this->runs, static fn (QuestionRun $run): int => $run->outputTokens))),
        ];
    }
}
