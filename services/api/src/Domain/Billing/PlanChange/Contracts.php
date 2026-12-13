<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Entity\Subscription;
use App\Enum\Plan;
use App\Enum\PlanSales;
use App\Enum\SubscriptionSource;
use App\Repository\TrialRepository;

/** Whether an organisation is on a contract or a staff-given trial, which changes by talking to Soirely and never through Compare plans (sc-3935, sc-147457). */
final readonly class Contracts
{
    public function __construct(
        private Catalogue $catalogue,
        private TrialRepository $trialRepository,
    ) {
    }

    /** An invoiced subscription, a trial whatever the catalogue says of how its plan is sold, or a plan sold by contract that no provider bills: staff put the organisation on it by hand. */
    public function covers(Subscription $subscription): bool
    {
        if (SubscriptionSource::Invoice === $subscription->getSource() || $this->isTrial($subscription)) {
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

    public function isTrial(Subscription $subscription): bool
    {
        return Plan::Free !== $subscription->getPlan() && null !== $this->trialRepository->findRunningOf($subscription->getOrganisation()->getId());
    }
}
