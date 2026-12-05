<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Entity\Subscription;
use App\Enum\Plan;
use App\Enum\PlanSales;
use App\Enum\SubscriptionSource;

/** Whether an organisation is on a contract, which changes by talking to Soirely and never through Compare plans (sc-3935). */
final readonly class Contracts
{
    public function __construct(
        private Catalogue $catalogue,
    ) {
    }

    /** An invoiced subscription, or a plan sold by contract that no provider bills: staff put the organisation on it by hand. */
    public function covers(Subscription $subscription): bool
    {
        if (SubscriptionSource::Invoice === $subscription->getSource()) {
            return true;
        }

        return
            Plan::Free !== $subscription->getPlan()
            && null === $subscription->getExternalRef()
            && PlanSales::Contract === $this->catalogue->soldTo($subscription)->plan($subscription->getPlan())->sales
        ;
    }

    /** A paid plan the provider bills and the catalogue sells through its checkout: the one a member changes on their own. */
    public function isSelfServe(Subscription $subscription): bool
    {
        return
            Plan::Free !== $subscription->getPlan()
            && null !== $subscription->getExternalRef()
            && !$this->covers($subscription)
            && PlanSales::SelfServe === $this->catalogue->soldTo($subscription)->plan($subscription->getPlan())->sales
        ;
    }
}
