<?php

declare(strict_types=1);

namespace App\Domain\Seating\AutoSeat;

use App\Domain\Seating\Moved;
use App\Entity\SeatingTable;

final readonly class Accepted
{
    /**
     * @param list<SeatingTable> $accepted
     * @param list<SeatingTable> $refused  changed since Propose
     */
    public function __construct(
        public Moved $moved,
        public array $accepted,
        public array $refused,
    ) {
    }
}
