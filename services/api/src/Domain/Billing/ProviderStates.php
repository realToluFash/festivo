<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Organisation\Plan\PlanChangeEffects;
use App\Entity\Subscription;

/** A provider's word on a subscription: a plan change it brings has the same effects as one by staff (sc-581, sc-3935). */
final readonly class ProviderStates
{
    public function __construct(
        private SubscriptionChanger $subscriptionChanger,
        private PlanChangeEffects $planChangeEffects,
    ) {
    }

    public function apply(Subscription $subscription, SubscriptionState $state, ChangedBy $by): bool
    {
        $plan = SubscriptionChanger::planUnder($state);

        if ($subscription->getPlan() === $plan) {
            return $this->subscriptionChanger->apply($subscription, $state, $by);
        }

        [, $effects] = $this->planChangeEffects->of($subscription, $plan, $by);

        return $this->subscriptionChanger->apply($subscription, $state, $by, $effects);
    }
}
