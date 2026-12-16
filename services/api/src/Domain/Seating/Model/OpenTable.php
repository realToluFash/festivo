<?php

declare(strict_types=1);

namespace App\Domain\Seating\Model;

use App\Entity\Guest;
use App\Entity\SeatingTable;

/** A table as Auto-seat (sc-4019) and the assistant (sc-3993) seat at it. */
final readonly class OpenTable
{
    /**
     * @param list<int>   $free       usable chairs nobody sits on, in order
     * @param list<int>   $wheelchair wheelchair spaces among them
     * @param list<Guest> $seated
     * @param string      $stamp      as Auto-seat stamps a table, so a later change refuses its Accept (sc-4019)
     */
    public function __construct(
        public SeatingTable $table,
        public array $free,
        public array $wheelchair,
        public bool $nearExit,
        public array $seated,
        public string $stamp,
    ) {
    }
}
