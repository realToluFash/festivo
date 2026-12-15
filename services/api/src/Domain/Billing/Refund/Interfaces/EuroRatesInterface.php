<?php

declare(strict_types=1);

namespace App\Domain\Billing\Refund\Interfaces;

use App\Domain\Billing\Refund\Model\EuroRates;

/** The ECB's euro reference rates, which turn a euro or pound refund into the USD the catalogue's threshold is in (sc-147456). */
interface EuroRatesInterface
{
    /** The day's rates, or the last published when the ECB has none yet today; null when none could be read. */
    public function latest(): ?EuroRates;
}
