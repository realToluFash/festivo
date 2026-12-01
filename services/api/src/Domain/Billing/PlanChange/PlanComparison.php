<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Entity\Subscription;
use App\Enum\CatalogueLimit;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\PlanSales;
use Psl\Vec;

/** Compare plans: the organisation's plan on the terms it was sold, every other on the terms in force, and under each what would change (sc-3935). */
final readonly class PlanComparison
{
    public function __construct(
        private Catalogue $catalogue,
        private PlanDifferences $planDifferences,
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

        return [
            'current' => $subscription->getPlan()->value,
            'currency' => $currency,
            'features' => Vec\map(PlanFeature::cases(), static fn (PlanFeature $feature): string => $feature->value),
            'plans' => Vec\map(Plan::cases(), function (Plan $plan) use (
                $subscription,
                $organisation,
                $currency,
                $current,
                $meter,
            ): array {
                $terms = $this->termsOf($subscription, $plan);
                $price = $terms->price($currency);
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
