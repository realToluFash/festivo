<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Plan;

use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Entity\Organisation;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\SubscriptionSource;
use App\Repository\SubscriptionRepository;
use Psl\Str;
use RuntimeException;

/** Staff moving an organisation's subscription to another plan by hand: the `manual` rail (sc-581, sc-3927). Nothing is cleared on a change: a setting is in force only while `EnterpriseSettings::inForce()` says so. */
final readonly class PlanChanger
{
    public const string CHANGED = 'organisation.plan_changed';
    public const string SUBJECT = 'Organisation';

    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private SubscriptionChanger $subscriptionChanger,
        private PlanChangeEffects $planChangeEffects,
    ) {
    }

    /** @return list<PlanFeature> the configured settings the change switched off, of which the administrators are told */
    public function change(Organisation $organisation, Plan $plan, string $agent, string $reason): array
    {
        $agent = Str\trim($agent);
        $reason = Str\trim($reason);

        if ('' === $agent) {
            throw new RuntimeException('Name the member of staff changing the plan.');
        }

        if ('' === $reason) {
            throw new RuntimeException('Give the reason for changing the plan.');
        }

        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());

        if ($subscription->getPlan() === $plan) {
            return [];
        }

        if (null !== $subscription->getUnconfirmedPurchase()) {
            throw new RuntimeException('A plan it bought is waiting for its first payment. Cancel that subscription at the provider first.');
        }

        $by = ChangedBy::staff($agent, $reason);
        [$switchedOff, $effects] = $this->planChangeEffects->of($subscription, $plan, $by);

        $this->subscriptionChanger->changePlan($subscription, $plan, SubscriptionSource::Manual, $by, $effects);

        return $switchedOff;
    }
}
