<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Enum\NotificationEventRule;

/** A type whose rule for a paused, finished or deleted event depends on what it says: a guest's change that calls the event off still goes once it is deleted (sc-4330). */
interface EventRuleByPayloadInterface
{
    /** @param array<string, mixed> $payload */
    public function eventRuleFor(array $payload): NotificationEventRule;
}
