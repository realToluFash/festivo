<?php

declare(strict_types=1);

namespace App\Tests\Double;

use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Billing\PlanChange\Exception\PaymentRefused;
use App\Entity\Subscription;
use App\Enum\BillingInterval;
use App\Enum\Plan;
use LogicException;

/** The provider as a test says it is: what it holds for every subscription, and what it gave up delivering. */
final class ScriptedPaymentProvider implements PaymentProviderInterface
{
    /** @var list<string> the changes and previews asked of it, in order */
    public array $asked = [];

    /** @param list<string> $undelivered */
    public function __construct(
        public ?SubscriptionState $held = null,
        public array $undelivered = [],
        public int $due = 0,
        public bool $refuses = false,
    ) {
    }

    public function checkout(Subscription $subscription, Plan $plan, Price $price, BillingInterval $interval): string
    {
        throw new LogicException('Nothing here opens a checkout.');
    }

    public function paymentMethodUpdate(Subscription $subscription): string
    {
        throw new LogicException('Nothing here opens a payment method page.');
    }

    public function checkoutPreview(Subscription $subscription, Plan $plan, Price $price, BillingInterval $interval): int
    {
        return $this->answer('checkoutPreview', $this->due);
    }

    public function yearlyPreview(Subscription $subscription, Plan $plan, Price $price): int
    {
        return $this->answer('yearlyPreview', $this->due);
    }

    public function switchToYearly(Subscription $subscription, Plan $plan, Price $price): void
    {
        $this->answer('switchToYearly', null);

        if ($this->refuses) {
            throw new PaymentRefused('The charge was refused.');
        }
    }

    public function cancelAtPeriodEnd(Subscription $subscription): ?SubscriptionState
    {
        return $this->answer('cancelAtPeriodEnd', $this->held);
    }

    public function cancelNow(Subscription $subscription): ?SubscriptionState
    {
        return $this->answer('cancelNow', $this->held);
    }

    public function resume(Subscription $subscription): ?SubscriptionState
    {
        return $this->answer('resume', $this->held);
    }

    public function keepSubscription(Subscription $subscription): void
    {
        $this->answer('keepSubscription', null);
    }

    public function subscriptionState(Subscription $subscription): ?SubscriptionState
    {
        return $this->held;
    }

    public function undeliveredEvents(): array
    {
        return $this->undelivered;
    }

    /**
     * @template T
     *
     * @param T $with
     *
     * @return T
     */
    private function answer(string $asked, mixed $with): mixed
    {
        $this->asked[] = $asked;

        return $with;
    }
}
