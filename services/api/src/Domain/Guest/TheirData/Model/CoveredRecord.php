<?php

declare(strict_types=1);

namespace App\Domain\Guest\TheirData\Model;

/** One guest record a request covers (sc-30193): a guest or a companion, on an event of the organisation's, deleted or not. */
final readonly class CoveredRecord
{
    /** @param 'email'|'mobile'|null $match what tied it to the request; null for the guest it started from, and for a companion */
    public function __construct(
        public string $id,
        public ?string $name,
        public ?string $email,
        public ?string $mobile,
        public string $eventId,
        public string $eventName,
        public ?string $eventDate,
        public bool $deletedEvent,
        public ?string $match,
        public ?string $hostId,
        public ?string $hostName,
        public bool $erased,
    ) {
    }
}
