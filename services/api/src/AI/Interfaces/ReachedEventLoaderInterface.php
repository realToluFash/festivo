<?php

declare(strict_types=1);

namespace App\AI\Interfaces;

use App\Entity\Event;
use Symfony\Component\Uid\Uuid;

/** Loads an event by its id alone, for `ToolReach` once it has checked the asking person's grants; a tool that takes it fails the declaration test (sc-79). */
interface ReachedEventLoaderInterface
{
    public function event(Uuid $eventId): ?Event;
}
