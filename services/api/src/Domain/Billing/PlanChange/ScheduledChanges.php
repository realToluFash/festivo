<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange;

use App\Audit\Auditor;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\Plan;
use App\Http\Exception\ApiException;
use DateTimeImmutable;
use Throwable;

/** A downgrade or cancellation waiting for the period's end, held at the provider, and its undoing (sc-3935). */
final readonly class ScheduledChanges
{
    public const string SCHEDULED = 'organisation.plan_change_scheduled';
    public const string UNDONE = 'organisation.plan_change_undone';

    public function __construct(
        private PaymentProviderInterface $paymentProvider,
        private SubscriptionChanger $subscriptionChanger,
        private Auditor $auditor,
    ) {
    }

    public function schedule(Subscription $subscription, User $by): void
    {
        try {
            $held = $this->paymentProvider->cancelAtPeriodEnd($subscription);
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

    public function undo(Subscription $subscription, User $by): void
    {
        $scheduled = $subscription->getScheduledPlan();

        if (null === $scheduled) {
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
