<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant;

use App\Entity\Guest;
use App\Entity\SeatingTable;

final readonly class RosterTable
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
