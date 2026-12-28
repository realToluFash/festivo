<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use App\Entity\Guest;

/** An Undo that puts back everyone it can. */
final readonly class Undone
{
    /**
     * @param list<Guest> $stayed  their old chair is gone, unusable or taken
     * @param list<Guest> $changed their seat changed since, so it was left as it is
     */
    public function __construct(
        public Moved $moved,
        public array $stayed,
        public array $changed,
    ) {
    }
}
