<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use DateTimeImmutable;
use Symfony\Component\Uid\Uuid;

/** A guest's automatic message about something that closes (sc-112821): its text, waiting for the morning or for credits, is Not sent: too late once that has closed for the guest. */
interface ClosesForGuestsInterface
{
    /**
     * @param array<string, mixed> $payload
     * @param list<Uuid>           $recipients
     *
     * @return array<string, DateTimeImmutable> by guest id, when the last thing it asks of them closes; a guest it asks nothing of is left out
     */
    public function closesFor(array $payload, array $recipients): array;
}
