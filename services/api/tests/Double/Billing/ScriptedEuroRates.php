<?php

declare(strict_types=1);

namespace App\Tests\Double\Billing;

use App\Domain\Billing\Refund\Interfaces\EuroRatesInterface;
use App\Domain\Billing\Refund\Model\EuroRates;
use DateTimeImmutable;

/** The demo's sample rates of 11 Dec 2026, or none when a test says the ECB cannot be read. */
final class ScriptedEuroRates implements EuroRatesInterface
{
    public bool $down = false;

    public float $usd = 1.0842;

    public function latest(): ?EuroRates
    {
        return $this->down ? null : new EuroRates(new DateTimeImmutable('2026-12-11'), ['USD' => $this->usd, 'GBP' => 0.8371]);
    }
}
