<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Domain\Billing\Catalogue\Model\PlanCatalogue;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Billing\Model\UnconfirmedPurchase;
use App\Entity\BillingAccount;
use App\Entity\CatalogueVersion;
use App\Entity\Subscription;
use App\Entity\SubscriptionChange;
use App\Enum\BillingInterval;
use App\Enum\Plan;
use App\Enum\SubscriptionChangeKind;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use Closure;
use DateTimeImmutable;
use DateTimeInterface;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Type;
use Psr\Clock\ClockInterface;

/** Every write to a subscription, whatever the rail: each provider's adapter turns its events into these calls, so nothing branches on `source` (sc-3927). */
final readonly class SubscriptionChanger
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
        private Entitlements $entitlements,
    ) {
    }

    /** @param ?Closure(): void $alongside written in the same transaction, such as the audit of the change */
    public function changePlan(Subscription $subscription, Plan $plan, SubscriptionSource $source, ChangedBy $by, ?Closure $alongside = null): void
    {
        $this->entityManager->wrapInTransaction(function () use ($subscription, $plan, $source, $by, $alongside): void {
            if ($subscription->getPlan() !== $plan) {
                $subscription->setPurchasedPrice(null);
                $this->record($subscription, SubscriptionChangeKind::Plan, $subscription->getPlan()->value, $plan->value, $by);
            }

            $subscription->changePlan($plan, $source);

            if (null !== $alongside) {
                $alongside();
            }
        });

        // After the commit: forgotten inside the transaction, a request in between re-caches the old plan.
        $this->entitlements->forget($subscription->getOrganisation()->getId());
    }

    /**
     * @param ?Closure(): void $alongside written in the same transaction
     *
     * @return bool false for a word older than the last applied (sc-3933), or the end of a subscription since replaced
     */
    public function apply(
        Subscription $subscription,
        SubscriptionState $state,
        ChangedBy $by,
        ?Closure $alongside = null,
        ?PlanCatalogue $purchase = null,
    ): bool {
        $at = $by->at ?? $this->clock->now();
        $last = $subscription->getProviderUpdatedAt();

        $ended = SubscriptionStatus::Cancelled === $state->status;
        $replaced =
            $ended
            && null !== $subscription->getExternalRef()
            && $subscription->getExternalRef() !== $state->externalRef;

        if ($replaced || null !== $last && $at < $last) {
            return false;
        }

        $this->entityManager->wrapInTransaction(function () use ($subscription, $state, $by, $at, $alongside, $ended, $purchase): void {
            $plan = self::planUnder($state);
            $startsPaying = Plan::Free === $subscription->getPlan() && Plan::Free !== $plan;

            if (Plan::Solo === $plan || Plan::Agency === $plan) {
                if (null !== $state->purchasedPrice || $subscription->getPlan() !== $plan
                    || ($state->interval ?? $subscription->getBillingInterval()) !== $subscription->getBillingInterval()
                ) {
                    $subscription->setPurchasedPrice($state->purchasedPrice);
                }
            } else {
                $subscription->setPurchasedPrice(null);
            }

            if ($subscription->getPlan() !== $plan) {
                $this->record($subscription, SubscriptionChangeKind::Plan, $subscription->getPlan()->value, $plan->value, $by);
                if (null !== $purchase && !$subscription->getCatalogueVersion()->getId()->equals($purchase->versionId)) {
                    $version = Type\instance_of(CatalogueVersion::class)->coerce(
                        $this->entityManager->getReference(CatalogueVersion::class, $purchase->versionId),
                    );
                    $this->record($subscription, SubscriptionChangeKind::CatalogueVersion, $subscription->getCatalogueVersion()->getName(), $purchase->name, $by);
                    $subscription->setCatalogueVersion($version);
                }
                $subscription->changePlan($plan, $state->source);
            }

            // Free runs on with no end and nobody bills it, so a subscription that has ended keeps neither (sc-3935).
            $periodEnd = $ended ? null : ($state->periodEnd ?? $subscription->getPeriodEnd());
            $interval = $ended ? null : ($state->interval ?? $subscription->getBillingInterval());
            $switchesToYearly = BillingInterval::Month === $subscription->getBillingInterval() && BillingInterval::Year === $interval;
            $billedFrom = $state->billedFrom ?? ($switchesToYearly || $startsPaying ? $state->currentPeriodStart : null);

            if (!self::same($subscription->getPeriodEnd(), $periodEnd)) {
                $this->record($subscription, SubscriptionChangeKind::PeriodEnd, $subscription->getPeriodEnd()?->format(DateTimeInterface::ATOM), $periodEnd?->format(DateTimeInterface::ATOM), $by);
                $subscription->changePeriod($periodEnd);
            }

            if (null !== $billedFrom && !self::same($subscription->getPeriodStart(), $billedFrom)) {
                $this->record($subscription, SubscriptionChangeKind::PeriodStart, $subscription->getPeriodStart()->format(DateTimeInterface::ATOM), $billedFrom->format(DateTimeInterface::ATOM), $by);
                $subscription->startPeriodAt($billedFrom);
            }

            if ($subscription->getBillingInterval() !== $interval) {
                $this->record($subscription, SubscriptionChangeKind::BillingInterval, $subscription->getBillingInterval()?->value, $interval?->value, $by);
                $subscription->changeBillingInterval($interval);
            }

            $this->reschedule(
                $subscription,
                $ended ? null : $state->scheduledPlan,
                $ended ? null : $state->scheduledAt,
                $by,
            );

            if ($subscription->getStatus() !== $state->status) {
                $this->record($subscription, SubscriptionChangeKind::Status, $subscription->getStatus()->value, $state->status->value, $by);
                $subscription->changeStatus($state->status, $at);
            }

            if (SubscriptionStatus::PastDue === $state->status) {
                $subscription->retryAt($state->retryAt);
            }

            $subscription->linkToProvider($state->source, $state->externalRef);
            $subscription->setUnconfirmedPurchase(null);
            $subscription->setProviderUpdatedAt($at);

            if (null !== $alongside) {
                $alongside();
            }
        });

        $this->entitlements->forget($subscription->getOrganisation()->getId());

        return true;
    }

    /**
     * Keeps a purchase beside the subscription, whose plan, source and status stay as they are until it is paid for (sc-220799).
     *
     * @return bool false for a word older than the last applied
     */
    public function hold(Subscription $subscription, UnconfirmedPurchase $purchase, ChangedBy $by): bool
    {
        return $this->keep($subscription, $purchase->state->externalRef, $purchase, $by);
    }

    /**
     * Forgets a held purchase the provider has ended. Unlinked too, or the organisation could never check out again.
     *
     * @return bool false for a word older than the last applied
     */
    public function dropPurchase(Subscription $subscription, ChangedBy $by): bool
    {
        return $this->keep($subscription, null, null, $by);
    }

    private function keep(Subscription $subscription, ?string $externalRef, ?UnconfirmedPurchase $purchase, ChangedBy $by): bool
    {
        $at = $by->at ?? $this->clock->now();
        $last = $subscription->getProviderUpdatedAt();

        if (null !== $last && $at < $last) {
            return false;
        }

        $this->entityManager->wrapInTransaction(static function () use ($subscription, $externalRef, $purchase, $at): void {
            $subscription->linkToProvider($subscription->getSource(), $externalRef);
            $subscription->setUnconfirmedPurchase($purchase?->toArray());
            $subscription->setProviderUpdatedAt($at);
        });

        return true;
    }

    /**
     * A change of status alone, such as a payment, which no state the provider holds orders against its other events (sc-3937).
     *
     * @param ?Closure(): void $alongside written in the same transaction
     */
    public function changeStatus(Subscription $subscription, SubscriptionStatus $status, ChangedBy $by, ?Closure $alongside = null): void
    {
        $this->entityManager->wrapInTransaction(function () use ($subscription, $status, $by, $alongside): void {
            if ($subscription->getStatus() !== $status) {
                $this->record($subscription, SubscriptionChangeKind::Status, $subscription->getStatus()->value, $status->value, $by);
                $subscription->changeStatus($status, $by->at ?? $this->clock->now());
            }

            if (null !== $alongside) {
                $alongside();
            }
        });

        $this->entitlements->forget($subscription->getOrganisation()->getId());
    }

    /**
     * Puts the subscription on a contract's or a trial's term, or back on Free when one ends: each of the plan, the plans version, the period and a provider's cancelled status that changes writes its line (sc-613, sc-147457).
     *
     * @param ?DateTimeImmutable $periodEnd null runs on with no end, as Free does
     * @param ?Closure(): void   $alongside written in the same transaction, such as the plan change's effects
     */
    public function moveOntoTerm(
        Subscription $subscription,
        Plan $plan,
        SubscriptionSource $source,
        CatalogueVersion $version,
        DateTimeImmutable $periodStart,
        ?DateTimeImmutable $periodEnd,
        ChangedBy $by,
        ?Closure $alongside = null,
    ): void {
        $this->entityManager->wrapInTransaction(function () use ($subscription, $plan, $source, $version, $periodStart, $periodEnd, $by, $alongside): void {
            if ($subscription->getPlan() !== $plan) {
                $this->record($subscription, SubscriptionChangeKind::Plan, $subscription->getPlan()->value, $plan->value, $by);
            }

            $subscription->changePlan($plan, $source);

            if ($subscription->getCatalogueVersion() !== $version) {
                $this->record($subscription, SubscriptionChangeKind::CatalogueVersion, $subscription->getCatalogueVersion()->getName(), $version->getName(), $by);
                $subscription->setCatalogueVersion($version);
            }

            if (!self::same($subscription->getPeriodStart(), $periodStart)) {
                $this->record($subscription, SubscriptionChangeKind::PeriodStart, $subscription->getPeriodStart()->format(DateTimeInterface::ATOM), $periodStart->format(DateTimeInterface::ATOM), $by);
                $subscription->startPeriodAt($periodStart);
            }

            if (!self::same($subscription->getPeriodEnd(), $periodEnd)) {
                $this->record($subscription, SubscriptionChangeKind::PeriodEnd, $subscription->getPeriodEnd()?->format(DateTimeInterface::ATOM), $periodEnd?->format(DateTimeInterface::ATOM), $by);
                $subscription->changePeriod($periodEnd);
            }

            $interval = $subscription->getBillingInterval();

            if (null !== $interval) {
                $this->record($subscription, SubscriptionChangeKind::BillingInterval, $interval->value, null, $by);
                $subscription->changeBillingInterval(null);
            }

            $this->reschedule($subscription, null, null, $by);

            if (SubscriptionStatus::Cancelled === $subscription->getStatus()) {
                $this->record($subscription, SubscriptionChangeKind::Status, $subscription->getStatus()->value, SubscriptionStatus::Active->value, $by);
                $subscription->changeStatus(SubscriptionStatus::Active, $by->at ?? $this->clock->now());
            }

            if (null !== $alongside) {
                $alongside();
            }
        });

        $this->entitlements->forget($subscription->getOrganisation()->getId());
    }

    public static function planUnder(SubscriptionState $state): Plan
    {
        return SubscriptionStatus::Cancelled === $state->status ? Plan::Free : $state->plan;
    }

    /** @param ?Closure(): void $alongside written in the same transaction */
    public function schedule(
        Subscription $subscription,
        ?Plan $plan,
        ?DateTimeImmutable $at,
        ChangedBy $by,
        ?Closure $alongside = null,
    ): void {
        $this->entityManager->wrapInTransaction(function () use ($subscription, $plan, $at, $by, $alongside): void {
            $this->reschedule($subscription, $plan, $at, $by);

            if (null !== $alongside) {
                $alongside();
            }
        });
    }

    /**
     * Moves each subscription onto the plan terms of `$version`, in one transaction (sc-3928).
     *
     * @param list<Subscription> $subscriptions
     * @param ?Closure(): void   $alongside     written in the same transaction, such as the audit of the move
     */
    public function moveToCatalogueVersion(array $subscriptions, CatalogueVersion $version, ChangedBy $by, ?Closure $alongside = null): void
    {
        $this->entityManager->wrapInTransaction(function () use ($subscriptions, $version, $by, $alongside): void {
            foreach ($subscriptions as $subscription) {
                if ($subscription->getCatalogueVersion() !== $version) {
                    $this->record($subscription, SubscriptionChangeKind::CatalogueVersion, $subscription->getCatalogueVersion()->getName(), $version->getName(), $by);
                    $subscription->setCatalogueVersion($version);
                }
            }

            if (null !== $alongside) {
                $alongside();
            }
        });

        foreach ($subscriptions as $subscription) {
            $this->entitlements->forget($subscription->getOrganisation()->getId());
        }
    }

    /**
     * Counts the subscription's periods from `$periodStart`, for a change the provider bills from a new date: an upgrade from Free, or a switch to yearly. A renewal never moves it (sc-3929, 24 Nov).
     *
     * @param ?Closure(): void $alongside written in the same transaction, such as the audit of the change
     */
    public function movePeriodStart(Subscription $subscription, DateTimeImmutable $periodStart, ChangedBy $by, ?Closure $alongside = null): void
    {
        $this->entityManager->wrapInTransaction(function () use ($subscription, $periodStart, $by, $alongside): void {
            $from = $subscription->getPeriodStart();

            if ($from->getTimestamp() !== $periodStart->getTimestamp()) {
                $this->record($subscription, SubscriptionChangeKind::PeriodStart, $from->format(DateTimeInterface::ATOM), $periodStart->format(DateTimeInterface::ATOM), $by);
                $subscription->startPeriodAt($periodStart);
            }

            if (null !== $alongside) {
                $alongside();
            }
        });

        $this->entitlements->forget($subscription->getOrganisation()->getId());
    }

    /** @param ?Closure(): void $alongside written in the same transaction, such as the credits that go with it */
    public function moveToAccount(Subscription $subscription, BillingAccount $account, ChangedBy $by, ?Closure $alongside = null): void
    {
        $this->entityManager->wrapInTransaction(function () use ($subscription, $account, $by, $alongside): void {
            $this->record($subscription, SubscriptionChangeKind::BillingAccount, $subscription->getBillingAccount()->getId()->toRfc4122(), $account->getId()->toRfc4122(), $by);
            $subscription->payBy($account);

            if (null !== $alongside) {
                $alongside();
            }
        });
    }

    private function reschedule(Subscription $subscription, ?Plan $plan, ?DateTimeImmutable $at, ChangedBy $by): void
    {
        if ($subscription->getScheduledPlan() !== $plan) {
            $this->record($subscription, SubscriptionChangeKind::ScheduledPlan, $subscription->getScheduledPlan()?->value, $plan?->value, $by);
        }

        $subscription->scheduleChange($plan, $at);
    }

    private function record(Subscription $subscription, SubscriptionChangeKind $kind, ?string $from, ?string $to, ChangedBy $by): void
    {
        $this->entityManager->persist(new SubscriptionChange(
            $subscription,
            $kind,
            $from,
            $to,
            $by->actorType,
            $by->actorId,
            $by->actorLabel,
            $by->reason,
            $by->at ?? $this->clock->now(),
        ));
    }

    private static function same(?DateTimeImmutable $one, ?DateTimeImmutable $other): bool
    {
        return $one?->getTimestamp() === $other?->getTimestamp();
    }
}
