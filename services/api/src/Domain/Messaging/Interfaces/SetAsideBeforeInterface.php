<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use DateTimeImmutable;

/** A paid message whose credits are set aside before it is queued. Should they be taken back first, it waits for others like the rest (sc-201663). */
interface SetAsideBeforeInterface extends UsageLineInterface
{
    /**
     * @param array<string, mixed> $payload
     *
     * @return DateTimeImmutable after which it is too late to send
     */
    public function goesBy(array $payload): DateTimeImmutable;

    /**
     * Its row in Waiting for credits: who it is for and what it is about, never a number.
     *
     * @param array<string, mixed> $payload
     *
     * @return array{name: string, title: string}
     */
    public function waitingAs(array $payload): array;
}
