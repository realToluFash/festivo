<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange;

use App\Audit\Auditor;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\PlanChange\Exception\RenewalInProgress;
use App\Domain\Billing\ProviderStates;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\BillingInterval;
use App\Enum\ErrorCode;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Http\Exception\ApiException;
use DateTimeImmutable;
use Psr\Clock\ClockInterface;
use Throwable;

/** A downgrade or cancellation waiting for the period's end, held at the provider, and its undoing (sc-3935). */
final readonly class ScheduledChanges
{
    public const string SCHEDULED = 'organisation.plan_change_scheduled';
    public const string UNDONE = 'organisation.plan_change_undone';

    private const string CANCEL_RENEWING = 'billing.cancel_renewing';

    public function __construct(
        private PaymentProviderInterface $paymentProvider,
        private SubscriptionChanger $subscriptionChanger,
        private Auditor $auditor,
        private PlanComparison $planComparison,
        private ClockInterface $clock,
        private ProviderStates $providerStates,
    ) {
    }

    public function schedule(Subscription $subscription, User $by): void
    {
        $end = $subscription->getPeriodEnd();
        if (SubscriptionSource::Paddle === $subscription->getSource() && null !== $end && $this->withinRenewalCutoff($end)) {
            throw new ApiException(ErrorCode::PlanRenewing, self::CANCEL_RENEWING);
        }

        try {
            $held = $this->paymentProvider->cancelAtPeriodEnd($subscription);
        } catch (RenewalInProgress $exception) {
            throw new ApiException(ErrorCode::PlanRenewing, self::CANCEL_RENEWING, previous: $exception);
        } catch (Throwable $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $exception);
        }

        if (null === $held?->scheduledPlan || null === $held->scheduledAt) {
            throw new ApiException(ErrorCode::ServiceUnavailable);
        }

        $this->record($subscription, $held->scheduledPlan, $held->scheduledAt, $by, self::SCHEDULED, [
            $subscription->getPlan()->value,
            $held->scheduledPlan->value,
        ]);
    }

    public function scheduleSolo(Subscription $subscription, BillingInterval $interval, User $by): void
    {
        $at = $this->requireBeforeRenewal($subscription);
        $price = $this->planComparison->paidMovePrice($subscription, Plan::Solo);

        try {
            $held = $this->paymentProvider->scheduleSolo($subscription, $price, $interval, $at);
        } catch (RenewalInProgress $exception) {
            throw new ApiException(ErrorCode::PlanRenewing, 'billing.plan_renewing', previous: $exception);
        } catch (Throwable $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $exception);
        }

        if (Plan::Solo !== $held->scheduledPlan || null === $held->scheduledAt) {
            throw new ApiException(ErrorCode::ServiceUnavailable);
        }

        $this->providerStates->apply($subscription, $held, ChangedBy::member($by->getId()));
    }

    public function requireBeforeRenewal(Subscription $subscription, bool $keeping = false): DateTimeImmutable
    {
        $end = $keeping ? $subscription->getScheduledAt() : $subscription->getPeriodEnd();
        if (
            null === $end
            || $this->withinRenewalCutoff($end)
            || SubscriptionStatus::Active !== $subscription->getStatus()
        ) {
            throw new ApiException(ErrorCode::PlanRenewing, $keeping ? 'billing.keep_agency_renewing' : 'billing.plan_renewing');
        }

        return $end;
    }

    public function undo(Subscription $subscription, User $by): void
    {
        $scheduled = $subscription->getScheduledPlan();

        if (null === $scheduled) {
            return;
        }

        if (Plan::Solo === $scheduled) {
            $this->keepAgency($subscription, $by);

            return;
        }

        try {
            $this->paymentProvider->keepSubscription($subscription);
        } catch (Throwable $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $exception);
        }

        $this->record($subscription, null, null, $by, self::UNDONE, [
            $scheduled->value,
            $subscription->getPlan()->value,
        ]);
    }

    private function withinRenewalCutoff(DateTimeImmutable $end): bool
    {
        return $this->clock->now() >= $end->modify('-30 minutes');
    }

    private function keepAgency(Subscription $subscription, User $by): void
    {
        $this->requireBeforeRenewal($subscription, keeping: true);
        $interval = $subscription->getBillingInterval() ?? throw new ApiException(
            ErrorCode::PlanChangeUnavailable,
            'billing.plan_change_unavailable',
        );
        $price = $this->planComparison->paidMovePrice($subscription, Plan::Agency);

        try {
            $held = $this->paymentProvider->keepAgency($subscription, $price, $interval);
        } catch (RenewalInProgress $exception) {
            throw new ApiException(ErrorCode::PlanRenewing, 'billing.keep_agency_renewing', previous: $exception);
        } catch (Throwable $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $exception);
        }

        if (Plan::Agency !== $held->plan || null !== $held->scheduledPlan) {
            throw new ApiException(ErrorCode::ServiceUnavailable);
        }

        $this->providerStates->apply($subscription, $held, ChangedBy::member($by->getId()));
    }

    /** @param array{string, string} $plans */
    private function record(
        Subscription $subscription,
        ?Plan $plan,
        ?DateTimeImmutable $at,
        User $by,
        string $action,
        array $plans,
    ): void {
        $this->subscriptionChanger->schedule(
            $subscription,
            $plan,
            $at,
            ChangedBy::member($by->getId()),
            function () use ($subscription, $by, $action, $plans): void {
                $this->auditor->record(
                    $action,
                    PlanChanger::SUBJECT,
                    $subscription->getOrganisation()->getId(),
                    Actor::User,
                    $by->getId(),
                    null,
                    ['plan' => $plans],
                );
            },
        );
    }
}
