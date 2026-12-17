<?php

declare(strict_types=1);

namespace App\Domain\Billing\Pricing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\PlanChange\PlanDifferences;
use App\Domain\Billing\Tax\CountryTable;
use App\Domain\Billing\Tax\PricesWithTax;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\PlanSales;
use Psl\Dict;
use Psl\Hash;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;
use Throwable;

/** What the plans cost a visitor with no account and no tax ID in a country (sc-131639), as Compare plans shows an owner billed there (sc-3935, sc-3940). */
final readonly class PublicPrices
{
    /** Well inside the 10 seconds the page waits, so a slow provider still leaves time to show the price before tax. */
    private const float PREVIEW_SECONDS = 3.0;

    /** While the provider is failing, one call a country a minute, however many visitors ask. */
    private const int FAILED_PREVIEW_SECONDS = 60;

    public function __construct(
        private Catalogue $catalogue,
        private CountryTable $countryTable,
        private PricesWithTax $pricesWithTax,
        private CacheInterface $taxPreviewsCache,
        private ClockInterface $clock,
    ) {
    }

    /** @return array<string, mixed> */
    public function in(string $countryCode): array
    {
        $catalogue = $this->catalogue->inForce();
        $country = $this->countryTable->of($countryCode);
        $currency = $country->currency;
        $terms = Dict\from_entries(Vec\map($catalogue->plans(), static fn (Plan $plan): array => [$plan->value, $catalogue->plan($plan)]));
        $prices = [];

        foreach ($country->sold ? $terms : [] as $plan => $planTerms) {
            $price = $this->shownPrice($planTerms, $countryCode);

            if (null !== $price) {
                $prices[$plan] = $price;
            }
        }

        $plus = !$country->withTax;

        if (!$plus && [] !== $prices) {
            $amounts = Dict\map($prices, static fn (Price $price): array => [$price->monthly, $price->yearly]);
            $key = Hash\hash(Json\encode([$catalogue->versionId->toRfc4122(), $countryCode, $currency, $amounts]), Hash\Algorithm::Sha256);
            $taxed = Type\nullable(Type\dict(Type\string(), Type\instance_of(Price::class)))->coerce($this->taxPreviewsCache->get(
                $key,
                function (ItemInterface $item) use ($countryCode, $currency, $prices): ?array {
                    try {
                        return $this->pricesWithTax->in($countryCode, $currency, $prices, self::PREVIEW_SECONDS);
                    } catch (Throwable) {
                        $item->expiresAfter(self::FAILED_PREVIEW_SECONDS);

                        return null;
                    }
                },
            ));

            // A price before tax, "plus" its name, is still true when the provider cannot say what the tax comes to.
            $plus = null === $taxed;
            $prices = $taxed ?? $prices;
        }

        $offer = $country->sold && FoundingOffer::shows($this->clock->now());

        return [
            'country' => $countryCode,
            'sold' => $country->sold,
            'currency' => $currency,
            'tax' => ['name' => $country->taxName->value, 'shown' => $plus ? 'plus' : 'included'],
            'features' => Vec\map(PlanFeature::cases(), static fn (PlanFeature $feature): string => $feature->value),
            'offer' => $offer
                ? [
                    'discountBasisPoints' => FoundingOffer::DISCOUNT_BASIS_POINTS,
                    'months' => FoundingOffer::MONTHS,
                    'lastStart' => FoundingOffer::LAST_START,
                ]
                : null,
            'plans' => Vec\map($terms, static function (PlanTerms $plan) use ($prices, $offer): array {
                $price = $prices[$plan->plan->value] ?? null;
                $founding = $offer && Plan::Enterprise === $plan->plan && PlanSales::Contract === $plan->sales && null !== $price
                    ? FoundingOffer::priceFrom($price)
                    : null;

                return [
                    'plan' => $plan->plan->value,
                    'sales' => $plan->sales->value,
                    'price' => null === $price ? null : ['month' => $price->monthly, 'year' => $price->yearly],
                    'foundingPrice' => null === $founding ? null : ['month' => $founding->monthly, 'year' => $founding->yearly],
                    'limits' => PlanDifferences::limits($plan),
                    'features' => Vec\map($plan->features(), static fn (PlanFeature $feature): string => $feature->value),
                ];
            }),
        ];
    }

    /** A contract plan's list price only where the catalogue publishes it: a price it withholds never reaches a visitor. */
    private function shownPrice(PlanTerms $terms, string $countryCode): ?Price
    {
        return PlanSales::Contract === $terms->sales && !$terms->listPricePublished ? null : $this->countryTable->planPrice($terms, $countryCode);
    }
}
