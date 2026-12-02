<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use DateTimeImmutable;
use Symfony\Component\Uid\Uuid;

/** What Send answers: the message, and for each channel the host ticked how many deliveries it queued and how many can't be told; for one that waits, when it goes and nothing queued yet (sc-3963). */
final readonly class GuestMessageSent
{
    /**
     * @param array<string, int> $queued
     * @param array<string, int> $notSent
     */
    public function __construct(
        public Uuid $id,
        public array $queued,
        public array $notSent,
        public ?DateTimeImmutable $goesAt = null,
    ) {
    }
}
