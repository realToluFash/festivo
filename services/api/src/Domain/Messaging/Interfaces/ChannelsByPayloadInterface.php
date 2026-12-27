<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Enum\NotificationChannel;

/** A guest automatic message whose channels depend on a setting read when it goes: Reminders to answer by SMS only while the host has ticked it (sc-163997). */
interface ChannelsByPayloadInterface
{
    /**
     * @param array<string, mixed> $payload
     *
     * @return list<NotificationChannel>
     */
    public function channelsFor(array $payload): array;
}
