<?php

declare(strict_types=1);

namespace App\Doctrine\Interfaces;

use App\Entity\Event;

/** A record of an event's service that says who did it (sc-207713). */
interface ServiceAttributionInterface
{
    public function getEvent(): Event;

    /** Names and links nobody any more, and keeps what happened and when. */
    public function clearAttribution(): void;
}
