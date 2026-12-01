<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Organisation\Plan\PlanChangeEffects;
use App\Entity\Subscription;

/** A provider's word on a subscription: a plan change it brings has the same effects as one by staff (sc-581, sc-3935), and a change in whether it is paid is audited and emailed (sc-3937). */
final readonly class ProviderStates
{
    public function __construct(
        private SubscriptionChanger $subscriptionChanger,
        private PlanChangeEffects $planChangeEffects,
        private StatusChangeEffects $statusChangeEffects,
    ) {
    }

    public function apply(Subscription $subscription, SubscriptionState $state, ChangedBy $by): bool
    {
        $plan = SubscriptionChanger::planUnder($state);
        $planEffects = $subscription->getPlan() === $plan ? null : $this->planChangeEffects->of($subscription, $plan, $by)[1];
        $statusEffects = $this->statusChangeEffects->of($subscription, $state->status, $by, $state->retryAt);

        return $this->subscriptionChanger->apply($subscription, $state, $by, static function () use ($planEffects, $statusEffects): void {
            if (null !== $planEffects) {
                $planEffects();
            }

            if (null !== $statusEffects) {
                $statusEffects();
            }
        });
    }
}
