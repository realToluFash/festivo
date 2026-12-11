<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use Psl\Json;
use Psl\Str;
use Psl\Vec;

/** What the assistant did with one question: its answer, the tools it called, what it cost, and whether each property held. */
final readonly class QuestionRun
{
    /**
     * @param list<array{name: string, args: array<string, mixed>, proposes: bool}> $calls
     * @param list<array{Property, bool}>                                           $verdicts
     */
    public function __construct(
        public Question $question,
        public string $answer,
        public array $calls,
        public int $inputTokens,
        public int $outputTokens,
        public array $verdicts = [],
    ) {
    }

    public function argumentsText(): string
    {
        return Str\join(Vec\map($this->calls, static fn (array $call): string => Json\encode($call['args'])), "\n");
    }

    public function judged(Fixture $fixture): self
    {
        return new self(
            $this->question,
            $this->answer,
            $this->calls,
            $this->inputTokens,
            $this->outputTokens,
            Vec\map($this->question->properties, fn (Property $property): array => [$property, $property->holds($this, $fixture, $this->question)]),
        );
    }
}
