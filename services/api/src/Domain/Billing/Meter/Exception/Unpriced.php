<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter\Exception;

use App\Enum\PriceGap;
use LogicException;

/** No unit-cost version prices the use, and the formula has no provider's price to work from (sc-3928). */
final class Unpriced extends LogicException
{
    public function __construct(
        string $message,
        public readonly PriceGap $gap = PriceGap::Unread,
    ) {
        parent::__construct($message);
    }
}
