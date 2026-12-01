<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Audit\Auditor;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Organisation\Plan\EnterpriseSettings;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\Organisation\Plan\PlanDowngradeMailer;
use App\Entity\Subscription;
use Psr\Clock\ClockInterface;

/** A provider's word on a subscription: a plan change it brings is audited, and one that switches settings off tells the administrators, as a change by staff does (sc-581, sc-3935). */
final readonly class ProviderStates
{
    public function __construct(
        private SubscriptionChanger $subscriptionChanger,
        private Catalogue $catalogue,
        private EnterpriseSettings $enterpriseSettings,
        private PlanDowngradeMailer $planDowngradeMailer,
        private Auditor $auditor,
        private ClockInterface $clock,
    ) {
    }

    public function apply(Subscription $subscription, SubscriptionState $state, ChangedBy $by): bool
    {
        $was = $subscription->getPlan();
        $plan = SubscriptionChanger::planUnder($state);

        if ($was === $plan) {
            return $this->subscriptionChanger->apply($subscription, $state, $by);
        }

        $organisation = $subscription->getOrganisation();
        $terms = $this->catalogue->soldTo($subscription);
        $switchedOff = $this->enterpriseSettings->switchedOff($organisation, $terms->plan($was), $terms->plan($plan));

        return $this->subscriptionChanger->apply($subscription, $state, $by, function () use (
            $organisation,
            $was,
            $plan,
            $by,
            $switchedOff,
        ): void {
            $this->auditor->record(
                PlanChanger::CHANGED,
                PlanChanger::SUBJECT,
                $organisation->getId(),
                $by->actorType,
                null,
                $by->actorLabel,
                [
                    'plan' => [$was->value, $plan->value],
                ],
            );

            if ([] !== $switchedOff) {
                $this->planDowngradeMailer->send($organisation, $switchedOff, $by->at ?? $this->clock->now());
            }
        });
    }
}
