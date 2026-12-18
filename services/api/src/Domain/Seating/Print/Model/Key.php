<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** The key beside a crowded plan, in points on the paper: its size, its columns' widths, and its rows and sections' names in reading order. */
final readonly class Key
{
    /** @param list<KeyRow> $rows */
    public function __construct(
        public float $px,
        public float $lead,
        public float $x0,
        public float $y0,
        public float $w,
        public float $refW,
        public float $nameW,
        public float $countW,
        public float $colW,
        public int $cols,
        public array $rows,
        public bool $fits,
    ) {
    }
}
