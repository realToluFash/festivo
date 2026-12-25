<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use BcMath\Number;
use Closure;
use Psl\Iter;
use Psl\Vec;

/** Planned, committed, paid and still to pay, in the event currency's minor unit, with how many of the lines under them are not priced yet (sc-89). Three different numbers and a fourth, never merged into one "actual". `counted` and `erased` are the lines under them whose cost is in `plannedMinor` and those whose staff pay is gone. */
final readonly class PlanFigures
{
    public function __construct(
        public Number $plannedMinor,
        public Number $committedMinor,
        public Number $paidMinor,
        public Number $outstandingMinor,
        public int $notPriced,
        public int $paidPayments = 0,
        public int $outstandingPayments = 0,
        public int $counted = 0,
        public int $erased = 0,
    ) {
    }

    /** @param list<self> $parts */
    public static function sum(array $parts): self
    {
        /** @param Closure(self): Number $of */
        $add = static fn (Closure $of): Number => Iter\reduce(Vec\map($parts, $of), static fn (Number $total, Number $one): Number => $total->add($one), new Number(0));

        return new self(
            $add(static fn (self $part): Number => $part->plannedMinor),
            $add(static fn (self $part): Number => $part->committedMinor),
            $add(static fn (self $part): Number => $part->paidMinor),
            $add(static fn (self $part): Number => $part->outstandingMinor),
            Iter\reduce($parts, static fn (int $count, self $part): int => $count + $part->notPriced, 0),
            Iter\reduce($parts, static fn (int $count, self $part): int => $count + $part->paidPayments, 0),
            Iter\reduce($parts, static fn (int $count, self $part): int => $count + $part->outstandingPayments, 0),
            Iter\reduce($parts, static fn (int $count, self $part): int => $count + $part->counted, 0),
            Iter\reduce($parts, static fn (int $count, self $part): int => $count + $part->erased, 0),
        );
    }

    /** @param list<LineCost> $lines */
    public static function ofLines(array $lines): self
    {
        return self::sum(Vec\map($lines, static fn (LineCost $cost): self => new self($cost->confirmedMinor, new Number(0), new Number(0), new Number(0), $cost->line->isNotPriced() ? 1 : 0, counted: $cost->erased ? 0 : 1, erased: $cost->erased ? 1 : 0)));
    }

    /** Null when the only cost under them was staff pay since erased (sc-206777). */
    public function planned(): ?Number
    {
        return 0 < $this->erased && 0 === $this->counted ? null : $this->plannedMinor;
    }
}
