<?php

declare(strict_types=1);

namespace App\Domain\Billing\Tax;

use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use Psl\Math;
use Psl\Vec;
use RuntimeException;

/** Prices as a buyer with no tax ID in a country pays them, with the tax the provider charges there (sc-3940). */
final readonly class PricesWithTax
{
    public function __construct(
        private PaymentProviderInterface $paymentProvider,
    ) {
    }

    /**
     * @template K of array-key
     *
     * @param array<K, Price> $prices
     * @param ?float          $within the seconds the provider may take before this throws
     *
     * @return array<K, Price> under the same keys; throws when the provider cannot say
     */
    public function in(string $countryCode, string $currency, array $prices, ?float $within = null): array
    {
        $taxed = [];

        foreach ($this->preview($countryCode, $currency, $prices, $within) as $key => $total) {
            if (null === $total['month'] || null === $total['year']) {
                throw new RuntimeException('The provider did not return every price with tax.');
            }

            $taxed[$key] = new Price($total['month'], $total['year']);
        }

        return $taxed;
    }

    /**
     * @template K of array-key
     *
     * @param array<K, Price> $prices
     *
     * @return array<K, array{month: non-negative-int|null, year: non-negative-int|null}>
     */
    public function preview(string $countryCode, string $currency, array $prices, ?float $within = null): array
    {
        if ([] === $prices) {
            return [];
        }

        $amounts = $this->paymentProvider->withTax($countryCode, $currency, Vec\flat_map(
            Vec\values($prices),
            static fn (Price $price): array => [$price->monthly, $price->yearly],
        ), $within);
        $taxed = [];
        $at = 0;

        foreach ($prices as $key => $_) {
            $taxed[$key] = [
                'month' => self::total($amounts[$at] ?? null),
                'year' => self::total($amounts[$at + 1] ?? null),
            ];
            $at += 2;
        }

        return $taxed;
    }

    /** @return non-negative-int|null */
    private static function total(?int $amount): ?int
    {
        return null === $amount ? null : Math\maxva(0, $amount);
    }
}
