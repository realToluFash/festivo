<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations\Model;

use DateTimeImmutable;

/** A guest whose record holds the address or number a message came from, with when Soirely last messaged them there. */
final readonly class MatchCandidate
{
    public function __construct(
        public string $guestId,
        public string $eventId,
        public DateTimeImmutable $addedAt,
        public ?DateTimeImmutable $lastMessagedAt,
    ) {
    }
}
