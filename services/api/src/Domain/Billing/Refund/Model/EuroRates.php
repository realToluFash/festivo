<?php

declare(strict_types=1);

namespace App\Domain\Billing\Refund\Model;

use DateTimeImmutable;
use Psl\Math;

/** The ECB's euro reference rates of one day: how many of each currency one euro buys. */
final readonly class EuroRates
{
    /** @param array<string, float> $perEuro by ISO 4217 code */
    public function __construct(
        public DateTimeImmutable $day,
        private array $perEuro,
    ) {
    }

    /** An amount in the minor unit of its currency as US cents: a euro at the USD rate directly, any other through the euro (USD rate ÷ its rate). Null for a currency the ECB does not publish. */
    public function usdCents(int $amount, string $currency): ?int
    {
        $factor = $this->usdPer($currency);

        return null === $factor ? null : (int) Math\round($amount * $factor);
    }

    /** The most of the currency, in its minor unit, worth no more than `$usdCents`; null for a currency the ECB does not publish. */
    public function upTo(int $usdCents, string $currency): ?int
    {
        $factor = $this->usdPer($currency);

        if (null === $factor) {
            return null;
        }

        $amount = (int) Math\floor($usdCents / $factor);

        while ($amount > 0 && $amount * $factor > $usdCents) {
            --$amount;
        }

        while (($amount + 1) * $factor <= $usdCents) {
            ++$amount;
        }

        return $amount;
    }

    private function usdPer(string $currency): ?float
    {
        if ('USD' === $currency) {
            return 1.0;
        }

        $usd = $this->perEuro['USD'] ?? null;
        $theirs = 'EUR' === $currency ? 1.0 : ($this->perEuro[$currency] ?? null);

        return null === $usd || null === $theirs || $theirs <= 0.0 ? null : $usd / $theirs;
    }
}
