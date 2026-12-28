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
     * @return bool whether what it was for has begun or been called off by now, so it waits for credits no longer
     */
    public function isTooLate(array $payload, DateTimeImmutable $now): bool;

    /**
     * @param array<string, mixed> $payload
     *
     * @return array{name: string, title: string} its row in Waiting for credits, never with the number
     */
    public function waitingAs(array $payload): array;
}
