<?php

declare(strict_types=1);

namespace App\Domain\Seating\Interfaces;

use App\Entity\SeatingPlan;
use Closure;

/** Tells Service a plan change may have moved a table into or out of a section, so the section's queue keeps its order (sc-36033). */
interface SectionsFollowerInterface
{
    /** Called before the change; the closure it returns is called after it is flushed, in the same transaction. */
    public function following(SeatingPlan $plan): Closure;
}
