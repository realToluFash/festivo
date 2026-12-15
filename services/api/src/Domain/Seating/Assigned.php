<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use App\Entity\Guest;

/** What Assign table did (sc-4025): the parties left out, each by its guest and its people. */
final readonly class Assigned
{
    /**
     * @param list<array{guest: Guest, size: int}> $noRoom
     * @param list<array{guest: Guest, size: int}> $notComing
     */
    public function __construct(
        public Moved $moved,
        public array $noRoom,
        public array $notComing,
        public bool $filledUp,
    ) {
    }
}
