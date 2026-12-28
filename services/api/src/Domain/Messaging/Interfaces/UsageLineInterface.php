<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Enum\UsageLine;

/** A paid message's line in Usage this period (sc-134121); a paid type without it counts under Other. */
interface UsageLineInterface
{
    /** @param array<string, mixed> $payload */
    public function usageLine(array $payload): UsageLine;
}
