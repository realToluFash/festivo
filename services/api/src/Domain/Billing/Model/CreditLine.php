<?php

declare(strict_types=1);

namespace App\Domain\Billing\Model;

use DateTimeImmutable;

/** One line of the credits list (sc-99054): a ledger entry, or a day's use of one channel summed, then `channel` and `units` say which and how many. */
final readonly class CreditLine
{
    public function __construct(
        public string $key,
        public string $kind,
        public int $credits,
        public DateTimeImmutable $at,
        public ?string $channel,
        public ?int $units,
    ) {
    }
}
