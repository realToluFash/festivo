<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Enum\ChargeSource;
use App\Enum\CostBasis;
use App\Enum\CostCategory;

/**
 * One cost as Start from brings it across (sc-96): its basis, category and rate, never a quantity. `rateMinor` is in the new event's currency, 0 waiting for a price when the source was priced in another; `actual` says it is the rate that actually applied, and otherwise `fallback` says why it is at its planned rate. The line's own markup or client price, and where its charge comes from by BudgetMargin's precedence, are set only for a reader who may see margin (sc-92).
 */
final readonly class SourceLine
{
    public const string OTHER_CURRENCY = 'other_currency';

    public function __construct(
        public string $label,
        public CostCategory $category,
        public CostBasis $basis,
        public ?int $rateMinor,
        public ?int $plannedRateMinor,
        public bool $actual,
        public ?string $fallback,
        public ?int $ownMarkupTenths = null,
        public ?int $clientPriceMinor = null,
        public ?ChargeSource $chargeSource = null,
        public ?int $chargeTenths = null,
    ) {
    }
}
