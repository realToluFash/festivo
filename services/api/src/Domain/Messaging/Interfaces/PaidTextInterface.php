<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use DateTimeImmutable;

/** A text to somebody who is not a guest that is still paid from the organisation's credits, held for them and for the night as a guest's is, and never sent to a number that stopped the organisation's texts (sc-77904). */
interface PaidTextInterface
{
    /**
     * @param array<string, mixed> $payload
     *
     * @return ?DateTimeImmutable when a text due now may go by the type's own quiet hours, or null for at once
     */
    public function releaseAt(array $payload, string $number, DateTimeImmutable $now): ?DateTimeImmutable;

    /** False for a text that is no use late: with no credits it is recorded Not sent at once rather than held for them (sc-96965). */
    public function waitsForCredits(): bool;
}
