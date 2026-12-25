<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use BcMath\Number;
use Psl\Iter;
use Psl\Vec;

/**
 * One course of a menu line (sc-163895): what its guests' picks cost, and the course's average, which kitchen's choice and every guest with no pick to cost are costed at. The average is kept as a whole-number fraction and is never rounded; each subtotal divides once, after multiplying by its guests, and rounds half up to the minor unit.
 */
final readonly class MenuCourseCost
{
    /** @param list<MenuCostRow> $rows
     * @param list<string>      $missing the dishes, or a dish's Everyone variants, whose missing cost leaves the average unpriced */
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
        public ?Number $averageNumerator,
        public ?Number $averageDenominator,
        public array $missing,
        public bool $noneForEveryone,
    ) {
    }

    public function averagePriced(): bool
    {
        return null !== $this->averageNumerator && null !== $this->averageDenominator;
    }

    /** The average to the minor unit, as a table shows it; a subtotal is worked from the unrounded one. */
    public function averageMinor(): ?int
    {
        return $this->atAverage(1);
    }

    /** That many guests at the course's average, rounded half up; null where the average is unpriced. */
    public function atAverage(int $guests): ?int
    {
        if (null === $this->averageNumerator || null === $this->averageDenominator) {
            return null;
        }

        $total = $this->averageNumerator->mul($guests);
        $twice = $this->averageDenominator->mul(2);

        return (int) $total->mul(2)->add($this->averageDenominator)->div($twice, 0)->value;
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
