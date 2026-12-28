<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant;

use App\Domain\Seating\Model\OpenTable;
use App\Entity\Guest;
use App\Entity\SeatingNote;
use App\Entity\SeatingPlan;
use Psl\Iter;
use Psl\Vec;

final readonly class Roster
{
    /**
     * @param list<OpenTable>             $tables           in reading order
     * @param list<list<Guest>>           $parties          coming without a seat, each lead first, in Without a seat's order
     * @param array<string, list<string>> $access           by guest id, their needs the room can answer (sc-4010)
     * @param list<SeatingNote>           $notes
     * @param list<string>                $mayBeSeated      every guest id on the list who may be seated
     * @param list<string>                $seated           every guest id with a seat on the plan
     * @param list<string>                $onList           every guest id on the event's list
     * @param bool                        $autoSeatProposes whether Auto-seat by group has a proposal on the plan (sc-4019)
     */
    public function __construct(
        public SeatingPlan $plan,
        public array $tables,
        public array $parties,
        public array $access,
        public array $notes,
        public array $mayBeSeated,
        public array $seated,
        public array $onList,
        public bool $autoSeatProposes,
    ) {
    }

    public function withoutSeat(): int
    {
        return Iter\count(Vec\flatten($this->parties));
    }
}
