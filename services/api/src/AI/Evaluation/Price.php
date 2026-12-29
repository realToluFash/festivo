<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use App\AI\Model\Tokens;
use Psl\Str;

/** A model's prices in USD per million tokens, as Anthropic's pricing page gave them on the day they were read, cache writes at the five-minute rate the request asks for (sc-141594). */
final readonly class Price
{
    public const string PAGE = 'https://platform.claude.com/docs/en/about-claude/pricing';

    public const string READ_ON = '2026-12-11';

    private const int MILLION = 1_000_000;

    public function __construct(
        public float $input,
        public float $cacheWrite,
        public float $cacheRead,
        public float $output,
        public ?int $longPromptFrom = null,
        public ?self $longPrompt = null,
    ) {
    }

    public static function of(string $model): ?self
    {
        return match ($model) {
            'claude-opus-5-5' => self::dearest(),
            'claude-sonnet-5-5' => new self(2.0, 2.50, 0.10, 10.0),
            'claude-haiku-5-5' => new self(0.10, 0.125, 0.01, 0.50, 100_000, new self(0.50, 0.625, 0.05, 2.50)),
            default => null,
        };
    }

    /** A model with no rate is over-counted, never missed (sc-80909). */
    public static function ofOrDearest(?string $model): self
    {
        return (null === $model ? null : self::of($model)) ?? self::dearest();
    }

    /** One response's cost; a prompt counts its cache reads and writes towards the long-prompt price, each response on its own. */
    public function usd(Tokens $tokens): float
    {
        $prompt = $tokens->input + $tokens->cacheCreationInput + $tokens->cacheReadInput;

        if (null !== $this->longPrompt && null !== $this->longPromptFrom && $prompt > $this->longPromptFrom) {
            return $this->longPrompt->usd($tokens);
        }

        return ($tokens->input * $this->input
            + $tokens->cacheCreationInput * $this->cacheWrite
            + $tokens->cacheReadInput * $this->cacheRead
            + $tokens->output * $this->output) / self::MILLION;
    }

    /** Opus 5.5's: a dearer model added to `of` takes its place here. */
    private static function dearest(): self
    {
        return new self(4.0, 5.0, 0.20, 20.0);
    }

    public function label(): string
    {
        $rates = static fn (self $price): string => Str\format('input %s, cache write %s, cache read %s, output %s', $price->input, $price->cacheWrite, $price->cacheRead, $price->output);

        return null === $this->longPrompt
            ? $rates($this)
            : Str\format('%s; over %d prompt tokens, %s', $rates($this), $this->longPromptFrom ?? 0, $rates($this->longPrompt));
    }
}
