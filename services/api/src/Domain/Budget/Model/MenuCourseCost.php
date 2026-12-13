<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use BcMath\Number;
use Psl\Iter;
use Psl\Vec;

/**
 * One course of a menu line (sc-163895): what its guests' picks cost, and the course's average, which kitchen's choice and every guest with no pick to cost are costed at. The average is a sum over a count and is never rounded; each subtotal is, half up to the minor unit.
 */
final readonly class MenuCourseCost
{
    /** Digits kept while dividing, past any minor unit, so a third rounds as a third does. */
    public const int SCALE = 12;

    /**
     * @param list<MenuCostRow> $rows
     * @param list<string>      $missing the dishes, or a dish's Everyone variants, whose missing cost leaves the average unpriced
     */
    public function __construct(
        public string $id,
        public string $name,
        public array $rows,
        public int $kitchen,
        public int $skipped,
        public int $notChosen,
        public int $needsHost,
        public int $menuChanged,
        public int $notNamed,
        public ?Number $averageSumMinor,
        public int $averageOf,
        public array $missing,
        public bool $noneForEveryone,
    ) {
    }

    public function averagePriced(): bool
    {
        return null !== $this->averageSumMinor && $this->averageOf > 0;
    }

    /** The average to the minor unit, as a table shows it; a subtotal is worked from the unrounded one. */
    public function averageMinor(): ?int
    {
        return $this->atAverage(1);
    }

    /** That many guests at the course's average, rounded half up; null where the average is unpriced. */
    public function atAverage(int $guests): ?int
    {
        if (null === $this->averageSumMinor || 0 === $this->averageOf) {
            return null;
        }

        return (int) $this->averageSumMinor->mul($guests)->div($this->averageOf, self::SCALE)->round(0)->value;
    }

    /** Kitchen's choice and the four with no pick to cost: costed at the average, or none of them where it is unpriced. */
    public function atAverageGuests(): int
    {
        return $this->kitchen + $this->notChosen + $this->needsHost + $this->menuChanged + $this->notNamed;
    }

    public function subtotalMinor(): int
    {
        $picked = Iter\reduce($this->rows, static fn (int $sum, MenuCostRow $row): int => $sum + ($row->subtotalMinor() ?? 0), 0);

        if (!$this->averagePriced()) {
            return $picked;
        }

        return $picked + Iter\reduce(
            [$this->kitchen, $this->notChosen, $this->needsHost, $this->menuChanged, $this->notNamed],
            fn (int $sum, int $guests): int => $sum + ($this->atAverage($guests) ?? 0),
            0,
        );
    }

    /** @return list<MenuCostRow> */
    public function unpricedRows(): array
    {
        return Vec\filter($this->rows, static fn (MenuCostRow $row): bool => $row->unpriced() && ($row->guests ?? 0) > 0);
    }
}
