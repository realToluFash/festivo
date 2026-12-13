<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits\Model;

use App\Enum\UsageKind;
use DateTimeImmutable;
use Psl\Math;

/** A use line support can credit back (sc-147455): one channel's sends on one day, what they took, and what credit backs already returned against it on the account. */
final readonly class CreditBackLine
{
    public function __construct(
        public UsageKind $channel,
        public DateTimeImmutable $date,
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
