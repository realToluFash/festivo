<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter\Model;

/** What a run of uses would take, read and not reserved (sc-3946): which of them the included amount and the credits cover, in order, and the credits they take. */
final readonly class UsageForecast
{
    /** @param list<bool> $covered one per use, in the order given */
    public function __construct(
        public array $covered,
        public int $credits,
        public int $creditsAfter,
    ) {
    }
}
