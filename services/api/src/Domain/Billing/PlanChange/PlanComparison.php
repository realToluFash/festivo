<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Tax\CountryTable;
use App\Domain\Billing\Tax\PricesWithTax;
use App\Entity\Subscription;
use App\Enum\ErrorCode;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\PlanSales;
use App\Http\Exception\ApiException;
use Psl\Vec;
use Throwable;

/** Compare plans: the organisation's plan on the terms it was sold, every other on the terms in force, and under each what would change (sc-3935). */
final readonly class PlanComparison
{
    public function __construct(
        private Catalogue $catalogue,
        private PlanDifferences $planDifferences,
        private CountryTable $countryTable,
        private PricesWithTax $pricesWithTax,
    ) {
    }

    /** The terms `$plan` has for this subscription: its own as sold, any other as the catalogue sells it now. */
    public function termsOf(Subscription $subscription, Plan $plan): PlanTerms
    {
        $catalogue = $plan === $subscription->getPlan()
            ? $this->catalogue->soldTo($subscription)
            : $this->catalogue->inForce();

        return $catalogue->plan($plan);
    }

    public function paidMovePrice(Subscription $subscription, Plan $plan): Price
    {
        $terms = $this->termsOf($subscription, $plan);
        if (PlanSales::SelfServe !== $terms->sales) {
            throw new ApiException(ErrorCode::PlanChangeUnavailable, 'billing.plan_change_unavailable');
        }

        $account = $subscription->getBillingAccount();
        $paid = $subscription->getPurchasedPrice();
        if ($plan === $subscription->getPlan() && null !== $paid && $paid['currency'] === $account->getCurrency()) {
            return new Price($paid['month'], $paid['year']);
        }

        return $this->countryTable->planPrice($terms, $account->getCountryCode(), $account->getCurrency(), $this->catalogue->inForce())
            ?? throw new ApiException(ErrorCode::PlanNotPriced, 'billing.plan_not_priced');
    }

    /** @return array<string, mixed> */
    public function read(Subscription $subscription, ?string $chosenCountry = null): array
    {
        $organisation = $subscription->getOrganisation();
        $current = $this->termsOf($subscription, $subscription->getPlan());
        $meter = $this->planDifferences->meter($organisation);
        $account = $subscription->getBillingAccount();
        $billingCountry = $account->getCountryCode();
        $countryCode = $chosenCountry ?? $billingCountry;
        $ownCountry = $billingCountry === $countryCode;
        $country = $this->countryTable->of($countryCode);
        $currency = $ownCountry ? $account->getCurrency() : $country->currency;
        $plus = !$country->withTax || ($ownCountry && null !== $account->getTaxId());
        $offered = $this->catalogue->inForce();
        $plans = $offered->plans();
        $prices = [];
        $taxed = [];

        foreach ($country->sold ? $plans : [] as $plan) {
            $price = $this->countryTable->planPrice($this->termsOf($subscription, $plan), $countryCode, $currency, $offered);

            if (null !== $price) {
                $prices[$plan->value] = $price;
            }
        }

        if (!$plus && [] !== $prices) {
            try {
                $taxed = $this->pricesWithTax->in($countryCode, $currency, $prices, 3.0);
            } catch (Throwable) {
                $plus = true;
            }
        }

        $billingSold = $this->countryTable->of($billingCountry)->sold;

        return [
            'current' => $subscription->getPlan()->value,
            'billingCountry' => $billingCountry,
            'country' => $countryCode,
            'sold' => $country->sold,
            'currency' => $currency,
            'tax' => ['name' => $country->taxName->value, 'shown' => $plus ? 'plus' : 'included'],
            'features' => Vec\map(PlanFeature::cases(), static fn (PlanFeature $feature): string => $feature->value),
            'plans' => Vec\map($plans, function (Plan $plan) use (
                $subscription,
                $organisation,
                $current,
                $meter,
                $taxed,
                $prices,
                $billingSold,
            ): array {
                $terms = $this->termsOf($subscription, $plan);
                $basePrice = $prices[$plan->value] ?? null;
                $price = $taxed[$plan->value] ?? $basePrice;

                return [
                    'plan' => $plan->value,
                    'step' => self::step($subscription->getPlan(), $terms, $billingSold),
                    'sales' => $terms->sales->value,
                    'listPricePublished' => $terms->listPricePublished,
                    'basePrice' => null === $basePrice ? null : ['month' => $basePrice->monthly, 'year' => $basePrice->yearly],
                    'price' => null === $price ? null : ['month' => $price->monthly, 'year' => $price->yearly],
                    'limits' => PlanDifferences::limits($terms),
                    'features' => Vec\map(
                        $terms->features(),
                        static fn (PlanFeature $feature): string => $feature->value,
                    ),
                    'changes' => $plan === $subscription->getPlan()
                        ? null
                        : $this->planDifferences->between($organisation, $current, $terms, $meter),
                ];
            }),
        ];
    }

    private static function step(Plan $current, PlanTerms $target, bool $sold): string
    {
        return match (true) {
            $current === $target->plan => 'current',
            Plan::Free === $target->plan => 'downgrade',
            PlanSales::Contract === $target->sales => 'talk',
            Plan::Free === $current && Plan::Enterprise === $target->plan => 'upgrade',
            Plan::Free === $current && $sold => 'buy',
            (Plan::Solo === $current || Plan::Agency === $current)
                && (Plan::Solo === $target->plan || Plan::Agency === $target->plan) => 'elsewhere',
            default => 'compare_only',
        };
    }
}
