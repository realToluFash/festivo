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

        return $terms->price($subscription->getBillingAccount()->getCurrency())
            ?? throw new ApiException(ErrorCode::PlanNotPriced, 'billing.plan_not_priced');
    }

    /** @return array<string, mixed> */
    public function read(Subscription $subscription): array
    {
        $organisation = $subscription->getOrganisation();
        $currency = $subscription->getBillingAccount()->getCurrency();
        $current = $this->termsOf($subscription, $subscription->getPlan());
        $meter = $this->planDifferences->meter($organisation);
        $account = $subscription->getBillingAccount();
        $country = $this->countryTable->of($account->getCountryCode());
        // With a tax ID, or where prices are shown before tax, the price is before tax and "plus" the tax's name; otherwise with it (sc-3940).
        $plus = null !== $account->getTaxId() || !$country->withTax;
        $plans = $this->catalogue->inForce()->plans();
        $taxed = [];

        if (!$plus) {
            try {
                $taxed = $this->taxed($subscription, $currency, $plans);
            } catch (Throwable) {
                // Before tax, "plus" its name, is still true when the provider cannot say what the tax comes to.
                $plus = true;
            }
        }

        return [
            'current' => $subscription->getPlan()->value,
            'currency' => $currency,
            'tax' => ['name' => $country->taxName->value, 'shown' => $plus ? 'plus' : 'included'],
            'features' => Vec\map(PlanFeature::cases(), static fn (PlanFeature $feature): string => $feature->value),
            'plans' => Vec\map($plans, function (Plan $plan) use (
                $subscription,
                $organisation,
                $currency,
                $current,
                $meter,
                $taxed,
                $country,
            ): array {
                $terms = $this->termsOf($subscription, $plan);
                $price = $terms->price($currency);
                $price = null === $price ? null : $taxed[$plan->value] ?? $price;

                return [
                    'plan' => $plan->value,
                    'step' => self::step($subscription->getPlan(), $terms, $country->sold),
                    'sales' => $terms->sales->value,
                    'listPricePublished' => $terms->listPricePublished,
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

    /**
     * @param list<Plan> $plans
     *
     * @return array<string, Price>
     */
    private function taxed(Subscription $subscription, string $currency, array $plans): array
    {
        $prices = [];

        foreach ($plans as $plan) {
            $price = $this->termsOf($subscription, $plan)->price($currency);

            if (null !== $price) {
                $prices[$plan->value] = $price;
            }
        }

        return $this->pricesWithTax->in($subscription->getBillingAccount()->getCountryCode(), $currency, $prices);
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
