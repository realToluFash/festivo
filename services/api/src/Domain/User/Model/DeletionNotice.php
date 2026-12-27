<?php

declare(strict_types=1);

namespace App\Domain\User\Model;

use App\Enum\NotificationChannel;

/** The last message to somebody whose account is gone, held in memory alone: by the time it is sent the database knows neither them nor their address. */
final readonly class DeletionNotice
{
    /** @param non-empty-string $address */
    public function __construct(
        public NotificationChannel $channel,
        public string $address,
        public string $locale,
        public string $day,
        public bool $appleByHand,
    ) {
    }
}
