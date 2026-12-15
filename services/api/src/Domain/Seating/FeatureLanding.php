<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use App\Entity\SeatingFeature;

/** A feature just added, and whether it landed at the room's centre or the nearest free floor to it. */
final readonly class FeatureLanding
{
    public function __construct(
        public SeatingFeature $feature,
        public bool $atCentre,
    ) {
    }
}
