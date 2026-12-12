<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter\Interfaces;

use App\Domain\Billing\Meter\Exception\PriceListUnreadable;

interface SmsPriceListInterface
{
    /**
     * @param string $country ISO 3166-1 alpha-2
     * @param int    $seconds how long to wait for the answer
     *
     * @return ?int<1, max> the dearest list price of one outbound SMS segment to the country, in micro-dollars, or null when none is published
     *
     * @throws PriceListUnreadable
     */
    public function microDollarsPerSegment(string $country, int $seconds): ?int;
}
