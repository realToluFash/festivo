<?php

declare(strict_types=1);

namespace App\Domain\User\Mail;

use DateTimeImmutable;

/** An email due at a moment ahead, on the one clock (sc-104): cancelled by its key while it waits, and recorded too late once what it says has passed. */
final readonly class MailTiming
{
    public function __construct(
        public DateTimeImmutable $dueAt,
        public string $cancellationKey,
        public ?DateTimeImmutable $sendBy = null,
    ) {
    }
}
