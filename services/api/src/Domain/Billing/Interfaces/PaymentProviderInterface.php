<?php

declare(strict_types=1);

namespace App\Domain\Billing\Interfaces;

use App\Domain\Billing\Catalogue\Model\CreditPack;
use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Billing\PlanChange\Exception\PaymentRefused;
use App\Domain\Billing\Refund\Exception\RefundRefused;
use App\Domain\Billing\Refund\Model\ProviderRefund;
use App\Domain\Billing\Tax\Exception\TaxIdRejected;
use App\Domain\Billing\Tax\Exception\TaxIdUnchecked;
use App\Entity\BillingAccount;
use App\Entity\Invoice;
use App\Entity\Subscription;
use App\Enum\BillingInterval;
use App\Enum\Plan;
use DateTimeImmutable;

/** The merchant of record behind the hosted checkout. Card details go to it and never to Soirely; what it sells is priced from the catalogue (sc-3933). */
interface PaymentProviderInterface
{
    /** @return string the reference the web opens the provider's hosted checkout with */
    public function checkout(Subscription $subscription, Plan $plan, Price $price, BillingInterval $interval): string;

    /**
     * A one-off transaction for a pack of credits, the pack's count on its price so the invoice list reads it (sc-3932, sc-3940).
     *
     * @return string the reference the web opens the provider's hosted checkout with
     */
    public function packCheckout(Subscription $subscription, CreditPack $pack, int $price): string;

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

    /** @return array{due: int, dueBeforeTax: int, next: int, nextBeforeTax: int} the provider's prorated charge and renewal totals */
    public function paidUpgradePreview(Subscription $subscription, Price $price, BillingInterval $interval): array;

    public function scheduleSolo(Subscription $subscription, Price $price, BillingInterval $interval, DateTimeImmutable $at): SubscriptionState;

    public function keepAgency(Subscription $subscription, Price $price, BillingInterval $interval): SubscriptionState;

    /** @return ?SubscriptionState what the provider holds once it will cancel at the period's end */
    public function cancelAtPeriodEnd(Subscription $subscription): ?SubscriptionState;

    /** @return ?SubscriptionState what the provider holds once it has cancelled, for an organisation read-only too long (sc-3937); a refusal is thrown with the provider's reason (sc-170199) */
    public function cancelNow(Subscription $subscription): ?SubscriptionState;

    /** Resumes a subscription the provider paused when its retries ran out, billing a new period from today (sc-3937). What it then holds arrives as the provider's events. */
    public function resume(Subscription $subscription): void;

    /** Removes the change the provider holds for later. */
    public function keepSubscription(Subscription $subscription): void;

    /** What the provider holds for the subscription now, or null when it holds nothing. */
    /** From now the account is billed for the subscription, in its currency at `$price`, nothing charged for the change: the next charge is the renewal (sc-3944). */
    public function moveSubscription(Subscription $subscription, BillingAccount $to, ?Price $price): void;

    public function subscriptionState(Subscription $subscription): ?SubscriptionState;

    /** Whether the provider has taken a payment of the subscription, not refunded, at or after `$since` (sc-220506). */
    public function paidSince(Subscription $subscription, DateTimeImmutable $since): bool;

    /** @return list<string> the events the provider gave up delivering after its last retry */
    public function undeliveredEvents(): array;

    /**
     * @throws TaxIdRejected  when the provider does not recognise the number for the country
     * @throws TaxIdUnchecked when the provider cannot check it now
     */
    public function addTaxId(Subscription $subscription, string $countryCode, string $number): string;

    /** Removing one the provider no longer holds is not a failure. */
    public function removeTaxId(Subscription $subscription): void;

    /** The account's contact address; with none left, nobody is written to for it again (sc-206806). */
    public function updateContact(BillingAccount $account): void;

    public function invoicePdf(string $invoiceRef): string;

    /**
     * Asks the provider to refund the payment: all of it when `$amount` is null, else that much, in the currency's minor unit, tax included. Nothing is refunded until its webhook says so (sc-147456).
     *
     * @return string the provider's reference for the refund, which its webhook names
     *
     * @throws RefundRefused when the provider turns it down, in its own words
     */
    public function refund(Invoice $invoice, ?int $amount, string $reason): string;

    /**
     * Every refund the provider holds on the payment, whoever asked for it (sc-166197).
     *
     * @return list<ProviderRefund>
     */
    public function refundsOf(Invoice $invoice): array;

    /**
     * @param list<int> $amounts in the currency's minor unit, before tax
     * @param ?float    $within  the seconds the provider may take, its answer included, before the call fails
     *
     * @return list<?int> each total with tax, in the same order, null for an unavailable total
     */
    public function withTax(string $countryCode, string $currency, array $amounts, ?float $within = null): array;
}
