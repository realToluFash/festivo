<?php

declare(strict_types=1);

namespace App\Domain\Budget\Assistant;

use DateTimeImmutable;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** The rate history gives one proposed line (sc-108): the median of three or more past events, the most recent of one or two. */
final readonly class PastRate
{
    public const int PATTERN = 3;

    /**
     * @param int     $events    how many past events it rests on
     * @param ?string $fromEvent the event it was taken from, below a pattern
     */
    public function __construct(
        public int $rateMinor,
        public int $events,
        public ?string $fromEvent,
        public int $lowMinor,
        public int $highMinor,
    ) {
    }

    /** @param non-empty-list<array{rateMinor: int, endsAt: DateTimeImmutable, event: string}> $past one per event */
    public static function of(array $past): self
    {
        $rates = Vec\sort(Vec\map($past, static fn (array $one): int => $one['rateMinor']));
        $count = Iter\count($rates);
        $low = Iter\first($rates) ?? 0;
        $high = Iter\last($rates) ?? 0;

        if ($count < self::PATTERN) {
            $latest = Iter\first(Vec\sort($past, static fn (array $a, array $b): int => $b['endsAt'] <=> $a['endsAt'])) ?? $past[0];

            return new self($latest['rateMinor'], $count, $latest['event'], $low, $high);
        }

        $middle = Math\div($count, 2);
        $median = 1 === $count % 2 ? $rates[$middle] : Math\div($rates[$middle - 1] + $rates[$middle] + 1, 2);

        return new self($median, $count, null, $low, $high);
    }
}
