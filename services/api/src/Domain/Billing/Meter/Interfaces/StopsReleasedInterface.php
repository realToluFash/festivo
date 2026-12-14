<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter\Interfaces;

use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;
use Symfony\Component\Uid\Uuid;

/** What sends paid messages on holds set aside before they go: told of each hold the 24-hour release let go of, it stops the messages still waiting on it (sc-127811). */
#[AutoconfigureTag(self::TAG)]
interface StopsReleasedInterface
{
    public const string TAG = 'app.stops_released';

    public function stopReleased(Uuid $reservationId): void;
}
