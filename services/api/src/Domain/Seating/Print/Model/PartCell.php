<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** sc-124567: one of the equal parts a plan too dense for one page prints in, lettered in reading order from the top left; its box in centimetres in the room. */
final readonly class PartCell
{
    public function __construct(
        public string $letter,
        public int $col,
        public int $row,
        public Box $box,
    ) {
    }
}
