<?php

declare(strict_types=1);

namespace App\Domain\Billing\Interfaces;

interface OwnerAlertSenderInterface
{
    public function enabled(): bool;

    public function send(string $message, string $eventId): bool;
}
