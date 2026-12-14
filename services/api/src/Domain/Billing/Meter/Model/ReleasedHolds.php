<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter\Model;

use Symfony\Component\Uid\Uuid;

/** One run of the release: the holds whose messages are now not to be sent, and the holds given back 30 days after hand-off. */
final readonly class ReleasedHolds
{
    /**
     * @param list<Uuid> $stopped
     * @param list<Uuid> $unreported
     */
    public function __construct(
        public array $stopped,
        public array $unreported,
    ) {
    }
}
