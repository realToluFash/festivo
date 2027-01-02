<?php

declare(strict_types=1);

namespace App\Domain\Billing\Model;

use App\Enum\BillingInterval;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use DateTimeImmutable;

/** What a provider says a subscription now is, in the shape every adapter normalises into (docs/architecture/billing.md, Payment rails). */
final readonly class SubscriptionState
{
    /**
     * @param ?DateTimeImmutable                                                               $periodEnd          null when the provider gives no period, as for a cancelled subscription: the end held stays
     * @param ?DateTimeImmutable                                                               $billedFrom         set when the provider says it has just begun billing, from the date it bills from
     * @param ?BillingInterval                                                                 $interval           null when the provider gives none: the interval held stays
     * @param ?Plan                                                                            $scheduledPlan      the plan the provider will move it to at `$scheduledAt`, null when no change waits
     * @param ?DateTimeImmutable                                                               $currentPeriodStart where the period it is billing began, which starts a new period only when a paid plan starts from Free or switches to yearly
     * @param ?DateTimeImmutable                                                               $retryAt            the provider's next try at a renewal that failed, null when it gives none (sc-3937)
     * @param ?array{country: string, currency: string, month: int<0, max>, year: int<0, max>} $purchasedPrice
     */
    public function __construct(
        public SubscriptionSource $source,
        public string $externalRef,
        public Plan $plan,
        public SubscriptionStatus $status,
        public ?DateTimeImmutable $periodEnd,
        public ?DateTimeImmutable $billedFrom = null,
        public ?BillingInterval $interval = null,
        public ?Plan $scheduledPlan = null,
        public ?DateTimeImmutable $scheduledAt = null,
        public ?DateTimeImmutable $currentPeriodStart = null,
        public ?DateTimeImmutable $retryAt = null,
        public ?array $purchasedPrice = null,
    ) {
    }

    public function withStatus(SubscriptionStatus $status): self
    {
        return new self(
            $this->source,
            $this->externalRef,
            $this->plan,
            $status,
            $this->periodEnd,
            $this->billedFrom,
            $this->interval,
            $this->scheduledPlan,
            $this->scheduledAt,
            $this->currentPeriodStart,
            SubscriptionStatus::PastDue === $status ? $this->retryAt : null,
            $this->purchasedPrice,
        );
    }
}
