<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange\Model;

/** What the organisation uses of the limits a plan change moves. */
final readonly class Meter
{
    public function __construct(
        public int $liveEvents,
        public int $teamSeats,
    ) {
    }
}
