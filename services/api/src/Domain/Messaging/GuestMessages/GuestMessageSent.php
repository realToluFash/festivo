<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use Symfony\Component\Uid\Uuid;

/** What Send answers: the message, and for each channel the host ticked how many deliveries it queued and how many can't be told. */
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
    ) {
    }
}
