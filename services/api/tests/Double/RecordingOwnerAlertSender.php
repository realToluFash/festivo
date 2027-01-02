<?php

declare(strict_types=1);

namespace App\Tests\Double;

use App\Domain\Billing\Interfaces\OwnerAlertSenderInterface;

final class RecordingOwnerAlertSender implements OwnerAlertSenderInterface
{
    /** @var list<array{message: string, eventId: string}> */
    public array $attempts = [];

    public bool $available = true;

    public function enabled(): bool
    {
        return true;
    }

    public function send(string $message, string $eventId): bool
    {
        $this->attempts[] = ['message' => $message, 'eventId' => $eventId];

        return $this->available;
    }
}
