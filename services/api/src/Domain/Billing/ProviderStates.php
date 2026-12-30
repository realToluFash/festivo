<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Audit\Auditor;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Credits\IncludedCredits;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Billing\PlanChange\ScheduledChanges;
use App\Domain\Organisation\Plan\PlanChangeEffects;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Entity\Subscription;
use App\Enum\Plan;
use App\Enum\SubscriptionStatus;
use App\Repository\InvoiceRepository;
use Psr\Clock\ClockInterface;

/** A provider's word on a subscription: a plan change it brings has the same effects as one by staff (sc-581, sc-3935), and a change in whether it is paid is audited and emailed (sc-3937). A read-only subscription becomes active only once a payment of its own is confirmed, whichever of the two Paddle delivers first (sc-220506). */
final readonly class ProviderStates
{
    public function __construct(
        private SubscriptionChanger $subscriptionChanger,
        private PlanChangeEffects $planChangeEffects,
        private StatusChangeEffects $statusChangeEffects,
        private ClockInterface $clock,
        private Catalogue $catalogue,
        private Auditor $auditor,
        private IncludedCredits $includedCredits,
        private InvoiceRepository $invoiceRepository,
    ) {
    }

    public function apply(Subscription $subscription, SubscriptionState $state, ChangedBy $by): bool
    {
        // The hold below is for a subscription that resumes, and one that starts from Free gets its credits under it.
        $starts = Plan::Free === $subscription->getPlan() && SubscriptionStatus::Active === $state->status;

        // A resumed subscription is `active` before its charge is paid, and `past_due` once it fails.
        if (SubscriptionStatus::ReadOnly === $subscription->getStatus()
            && (SubscriptionStatus::PastDue === $state->status || (SubscriptionStatus::Active === $state->status && !$this->isPaid($subscription, $state)))
        ) {
            $state = $state->withStatus(SubscriptionStatus::ReadOnly);
        }

        // A failure Paddle delivers after the payment that followed it (sc-3937).
        $changed = $subscription->getStatusChangedAt();
        if (SubscriptionStatus::PastDue === $state->status && null !== $changed && ($by->at ?? $this->clock->now()) < $changed) {
            $state = $state->withStatus($subscription->getStatus());
        }

        $plan = SubscriptionChanger::planUnder($state);
        $current = $subscription->getPlan();
        $purchase = $current !== $plan && (Plan::Solo === $plan || Plan::Agency === $plan)
            ? $this->catalogue->inForce()
            : null;
        $planEffects = $subscription->getPlan() === $plan ? null : $this->planChangeEffects->of($subscription, $plan, $by, destination: $purchase)[1];
        $statusEffects = $this->statusChangeEffects->of($subscription, $state->status, $by, $state->retryAt);

        $scheduled = $subscription->getScheduledPlan();
        $schedulesSolo = Plan::Solo !== $scheduled && Plan::Solo === $state->scheduledPlan;
        $keepsAgency = Plan::Solo === $scheduled && null === $state->scheduledPlan && Plan::Agency === $plan;

        $opensMonth = $starts && null !== $purchase;

        return $this->subscriptionChanger->apply($subscription, $state, $by, function () use ($subscription, $state, $by, $schedulesSolo, $keepsAgency, $opensMonth, $planEffects, $statusEffects): void {
            if ($schedulesSolo || $keepsAgency) {
                $this->auditor->record(
                    $schedulesSolo ? ScheduledChanges::SCHEDULED : ScheduledChanges::UNDONE,
                    PlanChanger::SUBJECT,
                    $subscription->getOrganisation()->getId(),
                    $by->actorType,
                    $by->actorId,
                    $by->actorLabel,
                    ['plan' => $schedulesSolo ? [Plan::Agency->value, Plan::Solo->value] : [Plan::Solo->value, Plan::Agency->value]],
                );
            }

            if (null !== $planEffects) {
                $planEffects();
            }

            if (null !== $statusEffects) {
                $statusEffects();
            }

            if ($opensMonth) {
                $this->includedCredits->planStarted($subscription);
            }

            if (SubscriptionStatus::Cancelled === $state->status) {
                $this->includedCredits->planEnded($subscription);
            }
        }, $purchase);
    }

    /** @return bool false unless the subscription is read-only and the payment completed after it became so */
    public function paid(Subscription $subscription, ChangedBy $by): bool
    {
        $since = $subscription->getReadOnlySince();

        if (SubscriptionStatus::ReadOnly !== $subscription->getStatus() || null === $since || ($by->at ?? $this->clock->now()) < $since) {
            return false;
        }

        $this->subscriptionChanger->changeStatus(
            $subscription,
            SubscriptionStatus::Active,
            $by,
            $this->statusChangeEffects->of($subscription, SubscriptionStatus::Active, $by),
        );

        return true;
    }

    private function isPaid(Subscription $subscription, SubscriptionState $state): bool
    {
        $since = $subscription->getReadOnlySince();

        return null !== $since && $this->invoiceRepository->isPaidSince($state->externalRef, $since);
    }
}
