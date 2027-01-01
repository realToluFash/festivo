<?php

declare(strict_types=1);

namespace App\AI\Exception;

use RuntimeException;

/** A floor plan of the evaluation set is not on this machine, so the run sends nothing (sc-3996). */
final class FloorPlanMissing extends RuntimeException
{
}
