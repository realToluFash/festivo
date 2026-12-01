<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Interfaces;

use App\Entity\Event;

/** Tells Service that an item started or stopped, so a course linked to it can prompt its fire on every Service view (sc-4009). */
interface ScheduleRanInterface
{
    public function ran(Event $event): void;
}
