<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

/** A type whose limit runs from when it was queued. The worker applies it to a row stored without one (sc-207430). */
interface LapsesAfterQueuedInterface
{
    /** @return non-empty-string an ISO 8601 duration */
    public function lapsesAfter(): string;
}
