<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use DateTimeImmutable;
use Symfony\Component\Uid\Uuid;

/** What Send answers: the message, and for each channel the host ticked how many deliveries it queued and how many can't be told; for one that waits, when it goes and nothing queued yet (sc-3963); and the time its bubble shows, so the app writes it before the conversation's read has it (sc-171771). */
final readonly class GuestMessageSent
{
    /**
     * @param array<string, int>                          $queued
     * @param array<string, int>                          $notSent
     * @param array{sms: int, whatsapp: int, guests: int} $held    what waits for credits, and the guests it waits for, each counted once (sc-3932)
     */
    public function __construct(
        public Uuid $id,
        public array $queued,
        public array $notSent,
        public ?DateTimeImmutable $goesAt = null,
        public array $held = ['sms' => 0, 'whatsapp' => 0, 'guests' => 0],
        public ?DateTimeImmutable $sentAt = null,
    ) {
    }
}
