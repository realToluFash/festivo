<?php

declare(strict_types=1);

namespace App\Domain\Billing\Pricing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\HardLimits;
use App\Domain\Billing\PlanChange\PlanDifferences;
use App\Domain\Billing\Tax\CountryTable;
use App\Domain\Billing\Tax\PricesWithTax;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\PlanSales;
use App\Http\Access\SignupAvailability;
use Psl\Dict;
use Psl\Hash;
use Psl\Json;
use Psl\Math;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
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
        private FoundingOffer $foundingOffer,
        private SignupAvailability $signupAvailability,
        #[Autowire('%env(bool:PUBLIC_EUR_PRICES)%')]
        private bool $publicEurPrices,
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

        $canPublishPrices = $country->sold && ($this->publicEurPrices || 'EUR' !== $currency);

        foreach ($canPublishPrices ? $terms : [] as $plan => $planTerms) {
            $price = $this->shownPrice($planTerms, $countryCode);

            if (null !== $price) {
                $prices[$plan] = $price;
            }
        }

        $offer = $this->offerIn($countryCode);
        $enterprise = Plan::Enterprise->value;
        $gb = 'GB' === $countryCode;
        $plus = !$country->withTax;
        $previews = $prices;
        $enterprisePrice = $prices[$enterprise] ?? null;

        if ($gb && null !== $offer && null !== $enterprisePrice) {
            $previews['introductory'] = new Price(
                FoundingOffer::introductoryPrice($enterprisePrice->monthly),
                FoundingOffer::introductoryPrice($enterprisePrice->yearly),
            );
        }

        $shown = Dict\map($prices, static fn (Price $price): array => ['month' => $price->monthly, 'year' => $price->yearly]);
        $introductory = null;

        if (!$plus && [] !== $previews) {
            $taxed = $this->taxedPrices($catalogue->versionId->toRfc4122(), $countryCode, $currency, $previews);
            $plus = null === $taxed;

            foreach ($taxed ?? [] as $plan => $price) {
                if (null === $price['month'] || null === $price['year']) {
                    $plus = $plus || !$gb || ($enterprise !== $plan && 'introductory' !== $plan);
                }
            }

            if (!$plus && null !== $taxed) {
                $shown = $taxed;
            }

            if ($gb) {
                $introductory = self::available($taxed['introductory'] ?? null);
                $shown[$enterprise] = self::available($taxed[$enterprise] ?? null);
            }
        }

        return [
            'country' => $countryCode,
            'sold' => $country->sold,
            'currency' => $currency,
            'tax' => ['name' => $country->taxName->value, 'shown' => $plus ? 'plus' : 'included'],
            'features' => Vec\map(PlanFeature::cases(), static fn (PlanFeature $feature): string => $feature->value),
            'offer' => $offer,
            'plans' => Vec\map($terms, static function (PlanTerms $plan) use ($shown, $offer, $gb, $introductory): array {
                $price = $shown[$plan->plan->value] ?? null;
                $founding = null;

                if (null !== $offer && Plan::Enterprise === $plan->plan && PlanSales::Contract === $plan->sales) {
                    $founding = $gb || null === $price ? $introductory : [
                        'month' => null === $price['month'] ? null : FoundingOffer::introductoryPrice($price['month']),
                        'year' => null === $price['year'] ? null : FoundingOffer::introductoryPrice($price['year']),
                    ];
                }

                $limits = PlanDifferences::limits($plan);
                $limits['peoplePerEvent'] = Math\minva(HardLimits::EVENT_CAPACITY, $limits['peoplePerEvent'] ?? HardLimits::EVENT_CAPACITY);

                return [
                    'plan' => $plan->plan->value,
                    'sales' => $plan->sales->value,
                    'price' => $price,
                    'foundingPrice' => $founding,
                    'limits' => $limits,
                    'features' => Vec\map($plan->features(), static fn (PlanFeature $feature): string => $feature->value),
                ];
            }),
        ];
    }

    /** @return ?array{discountBasisPoints: int, months: int, lastStart: string} */
    public function offerIn(string $countryCode): ?array
    {
        if (!$this->signupAvailability->isOpen()) {
            return null;
        }

        return $this->foundingOffer->visibleIn($this->countryTable->of($countryCode)->sold, $this->clock->now());
    }

    /**
     * @param array<string, Price> $prices
     *
     * @return ?array<string, array{month: ?int, year: ?int}>
     */
    private function taxedPrices(string $version, string $country, string $currency, array $prices): ?array
    {
        $amounts = Dict\map($prices, static fn (Price $price): array => [$price->monthly, $price->yearly]);
        $key = Hash\hash(Json\encode(['period-totals', $version, $country, $currency, $amounts]), Hash\Algorithm::Sha256);

        return Type\nullable(Type\dict(Type\string(), Type\shape([
            'month' => Type\nullable(Type\int()),
            'year' => Type\nullable(Type\int()),
        ])))->coerce($this->taxPreviewsCache->get($key, function (ItemInterface $item) use ($country, $currency, $prices): ?array {
            try {
                $taxed = $this->pricesWithTax->preview($country, $currency, $prices, self::PREVIEW_SECONDS);

                foreach ($taxed as $price) {
                    if (null === $price['month'] || null === $price['year']) {
                        $item->expiresAfter(self::FAILED_PREVIEW_SECONDS);
                        break;
                    }
                }

                return $taxed;
            } catch (Throwable) {
                $item->expiresAfter(self::FAILED_PREVIEW_SECONDS);

                return null;
            }
        }));
    }

    /**
     * @param ?array{month: ?int, year: ?int} $price
     *
     * @return ?array{month: ?int, year: ?int}
     */
    private static function available(?array $price): ?array
    {
        return null === $price || (null === $price['month'] && null === $price['year']) ? null : $price;
    }

    /** A contract plan's list price only where the catalogue publishes it: a price it withholds never reaches a visitor. */
    private function shownPrice(PlanTerms $terms, string $countryCode): ?Price
    {
        return PlanSales::Contract === $terms->sales && !$terms->listPricePublished ? null : $this->countryTable->planPrice($terms, $countryCode);
    }
}
