<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits\Model;

use App\Enum\UsageKind;
use DateTimeImmutable;
use Psl\Math;

/** A use line support can credit back (sc-147455): one channel's sends over one organisation's day, from its first moment up to the next day's, in UTC (sc-169340); what they took, and what applied credit backs on the account count against them. */
final readonly class CreditBackLine
{
    public function __construct(
        public UsageKind $channel,
        public DateTimeImmutable $date,
        public DateTimeImmutable $from,
        public DateTimeImmutable $until,
        public int $units,
        public int $used,
        public int $returned,
    ) {
    }

    public function left(): int
    {
        return Math\maxva(0, $this->used - $this->returned);
    }
}
