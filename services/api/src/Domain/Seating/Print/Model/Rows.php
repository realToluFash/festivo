<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** The rows a margin line may turn on, for the starts a name may sit at. */
final readonly class Rows
{
    /**
     * @param list<array{float, float}> $starts    each start's row and the margin's edge its line leaves from
     * @param list<float>               $ys        every row a line may turn on
     * @param list<string>              $yNames    each of $ys's name
     * @param list<float>               $lastYs    the starts' rows in order, the only ones a line's last turn may reach
     * @param list<string>              $lastNames each of $lastYs's name
     * @param array<string, float>      $edges     each start's edge by its row
     */
    public function __construct(
        public array $starts,
        public array $ys,
        public array $yNames,
        public array $lastYs,
        public array $lastNames,
        public array $edges,
    ) {
    }
}
