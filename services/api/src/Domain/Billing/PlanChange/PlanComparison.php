<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Tax\CountryTable;
use App\Entity\Subscription;
use App\Enum\CatalogueLimit;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\PlanSales;
use Psl\Math;
use Psl\Vec;
use Throwable;

/** Compare plans: the organisation's plan on the terms it was sold, every other on the terms in force, and under each what would change (sc-3935). */
final readonly class PlanComparison
{
    public function __construct(
        private Catalogue $catalogue,
        private PlanDifferences $planDifferences,
        private CountryTable $countryTable,
        private PaymentProviderInterface $paymentProvider,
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
        $taxed = [];

        if (!$plus) {
            try {
                $taxed = $this->taxed($subscription, $currency);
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
            'plans' => Vec\map(Plan::cases(), function (Plan $plan) use (
                $subscription,
                $organisation,
                $currency,
                $current,
                $meter,
                $taxed,
            ): array {
                $terms = $this->termsOf($subscription, $plan);
                $price = $terms->price($currency);
                $price = null === $price ? null : $taxed[$plan->value] ?? $price;
                $allowed = static fn (CatalogueLimit $limit): ?int => $terms->limit($limit)->allowance->amount;

                return [
                    'plan' => $plan->value,
                    'step' => self::step($subscription->getPlan(), $terms),
                    'sales' => $terms->sales->value,
                    'listPricePublished' => $terms->listPricePublished,
                    'price' => null === $price ? null : ['month' => $price->monthly, 'year' => $price->yearly],
                    'limits' => [
                        'liveEvents' => $allowed(CatalogueLimit::LiveEvents),
                        'peoplePerEvent' => $allowed(CatalogueLimit::GuestsPerEvent),
                        'teamSeats' => $allowed(CatalogueLimit::TeamSeats),
                        ...PlanDifferences::monthly($terms),
                    ],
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

    /** @return array<string, Price> each priced plan's price with the tax the provider charges in the account's country */
    private function taxed(Subscription $subscription, string $currency): array
    {
        $prices = [];

        foreach (Plan::cases() as $plan) {
            $price = $this->termsOf($subscription, $plan)->price($currency);

            if (null !== $price) {
                $prices[$plan->value] = $price;
            }
        }

        if ([] === $prices) {
            return [];
        }

        $amounts = $this->paymentProvider->withTax($subscription, Vec\flat_map(
            Vec\values($prices),
            static fn (Price $price): array => [$price->monthly, $price->yearly],
        ));
        $taxed = [];
        $at = 0;

        foreach ($prices as $plan => $price) {
            $taxed[$plan] = new Price(Math\maxva(0, $amounts[$at] ?? 0), Math\maxva(0, $amounts[$at + 1] ?? 0));
            $at += 2;
        }

        return $taxed;
    }

    private static function step(Plan $current, PlanTerms $target): string
    {
        return match (true) {
            $current === $target->plan => 'current',
            $target->plan->isBelow($current) => 'downgrade',
            PlanSales::Contract === $target->sales => 'talk',
            default => 'upgrade',
        };
    }
}
