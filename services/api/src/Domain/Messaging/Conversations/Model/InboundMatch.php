<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations\Model;

/** Where an inbound message lands: a guest, and how many guests held its sender, or an event with no guest (Not matched). */
final readonly class InboundMatch
{
    public function __construct(
        public string $eventId,
        public ?string $guestId,
        public int $sharedBy,
    ) {
    }
}
