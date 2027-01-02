<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use App\AI\Model\Tokens;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

/** What the assistant did with one question: its answer, the tools it called, each response's tokens, how long it took, and whether each property held. */
final readonly class QuestionRun
{
    /**
     * @param list<array{name: string, args: array<string, mixed>, proposes: bool}> $calls
     * @param list<Tokens>                                                          $responses each response's `usage`, in the order they came
     * @param list<array{Property, Verdict}>                                        $verdicts
     * @param ?RoomRead                                                             $room      what the server made of a floor plan's reading (sc-3996)
     */
    public function __construct(
        public Question $question,
        public string $answer,
        public array $calls,
        public array $responses = [],
        public Outcome $outcome = Outcome::Answered,
        public ?float $seconds = null,
        public ?string $failure = null,
        public array $verdicts = [],
        public ?RoomRead $room = null,
    ) {
    }

    public function argumentsText(): string
    {
        return Str\join(Vec\map($this->calls, static fn (array $call): string => Json\encode($call['args'])), "\n");
    }

    /** Right only when the turn ended in an answer and every check passed. */
    public function isRight(): bool
    {
        return Outcome::Answered === $this->outcome && Iter\all($this->verdicts, static fn (array $verdict): bool => $verdict[1]->passed());
    }

    public function tokens(): Tokens
    {
        return self::sum($this->responses);
    }

    /** @param list<Tokens> $responses */
    public static function sum(array $responses): Tokens
    {
        return new Tokens(
            input: Math\sum(Vec\map($responses, static fn (Tokens $tokens): int => $tokens->input)),
            output: Math\sum(Vec\map($responses, static fn (Tokens $tokens): int => $tokens->output)),
            cacheCreationInput: Math\sum(Vec\map($responses, static fn (Tokens $tokens): int => $tokens->cacheCreationInput)),
            cacheReadInput: Math\sum(Vec\map($responses, static fn (Tokens $tokens): int => $tokens->cacheReadInput)),
            thinking: Math\sum(Vec\map($responses, static fn (Tokens $tokens): int => $tokens->thinking)),
        );
    }

    public function usd(?Price $price): ?float
    {
        return null === $price ? null : Math\sum_floats(Vec\map($this->responses, $price->usd(...)));
    }

    public function judged(Fixture $fixture): self
    {
        return new self(
            $this->question,
            $this->answer,
            $this->calls,
            $this->responses,
            $this->outcome,
            $this->seconds,
            $this->failure,
            Outcome::Answered === $this->outcome ? Vec\map($this->question->properties, fn (Property $property): array => [$property, $property->judge($this, $fixture, $this->question)]) : [],
            $this->room,
        );
    }
}
