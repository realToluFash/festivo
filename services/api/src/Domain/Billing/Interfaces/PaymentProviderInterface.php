<?php

declare(strict_types=1);

namespace App\Domain\Billing\Interfaces;

use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Billing\PlanChange\Exception\PaymentRefused;
use App\Entity\Subscription;
use App\Enum\BillingInterval;
use App\Enum\Plan;

/** The merchant of record behind the hosted checkout. Card details go to it and never to Soirely; what it sells is priced from the catalogue (sc-3933). */
interface PaymentProviderInterface
{
    /** @return string the reference the web opens the provider's hosted checkout with */
    public function checkout(Subscription $subscription, Plan $plan, Price $price, BillingInterval $interval): string;

    /** @return string the reference the web opens the provider's hosted page for a new payment method with */
    public function paymentMethodUpdate(Subscription $subscription): string;

    /** @return int what a new subscription would charge today, in the currency's minor unit, tax included as the provider works it out */
    public function checkoutPreview(
        Subscription $subscription,
        Plan $plan,
        Price $price,
        BillingInterval $interval,
    ): int;

    /** @return int what switching to yearly would charge today, in the minor unit: the year, less what is left of the month */
    public function yearlyPreview(Subscription $subscription, Plan $plan, Price $price): int;

    /**
     * Charges the saved payment method for the year and bills yearly from today. The subscription changes only by the webhook.
     *
     * @throws PaymentRefused when the charge is refused, and nothing changes
     */
    public function switchToYearly(Subscription $subscription, Plan $plan, Price $price): void;

    /** @return ?SubscriptionState what the provider holds once it will cancel at the period's end */
    public function cancelAtPeriodEnd(Subscription $subscription): ?SubscriptionState;

    /** @return ?SubscriptionState what the provider holds once it has cancelled, for an organisation read-only too long (sc-3937) */
    public function cancelNow(Subscription $subscription): ?SubscriptionState;

    /** @return ?SubscriptionState what the provider holds once it has resumed a subscription it paused when its retries ran out, billing a new period from today (sc-3937) */
    public function resume(Subscription $subscription): ?SubscriptionState;

    /** Removes the change the provider holds for later. */
    public function keepSubscription(Subscription $subscription): void;

    /** What the provider holds for the subscription now, or null when it holds nothing. */
    public function subscriptionState(Subscription $subscription): ?SubscriptionState;

    /** @return list<string> the events the provider gave up delivering after its last retry */
    public function undeliveredEvents(): array;
}
