<?php

declare(strict_types=1);

namespace App\Tests\Double;

use App\Domain\Billing\Catalogue\Model\CreditPack;
use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Billing\PlanChange\Exception\PaymentRefused;
use App\Domain\Billing\Tax\Exception\TaxIdRejected;
use App\Domain\Billing\Tax\Exception\TaxIdUnchecked;
use App\Entity\BillingAccount;
use App\Entity\Invoice;
use App\Entity\Subscription;
use App\Enum\BillingInterval;
use App\Enum\Plan;
use DateTimeImmutable;
use LogicException;
use Psl\Math;
use Psl\Vec;
use RuntimeException;

/** The provider as a test says it is: what it holds for every subscription, and what it gave up delivering. */
final class ScriptedPaymentProvider implements PaymentProviderInterface
{
    /** @var list<string> the changes and previews asked of it, in order */
    public array $asked = [];

    /** @var list<array{string, string, ?int}> each subscription moved: its organisation, the currency and the monthly price it moved to */
    public array $moved = [];

    /** @param list<string> $undelivered */
    public function __construct(
        public ?SubscriptionState $held = null,
        public array $undelivered = [],
        public int $due = 0,
        public bool $refuses = false,
        /** What the next tax ID call does: `accepted`, `rejected`, `unchecked` or `fails`. */
        public string $taxIdAnswer = 'accepted',
        /** The tax, in percent, the provider adds to a price shown. */
        public int $taxPercent = 10,
        public ?string $pdf = 'https://paddle.test/invoices/inv.pdf',
        public bool $paid = false,
    ) {
    }

    public function checkout(Subscription $subscription, Plan $plan, Price $price, BillingInterval $interval): string
    {
        throw new LogicException('Nothing here opens a checkout.');
    }

    public function packCheckout(Subscription $subscription, CreditPack $pack, int $price): string
    {
        return $this->answer('packCheckout', 'txn_pack_' . $pack->credits);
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

    public function paidUpgradePreview(Subscription $subscription, Price $price, BillingInterval $interval): array
    {
        $next = BillingInterval::Month === $interval ? $price->monthly : $price->yearly;

        return $this->answer('paidUpgradePreview', [
            'due' => $this->due,
            'dueBeforeTax' => $this->due,
            'next' => $next,
            'nextBeforeTax' => $next,
        ]);
    }

    public function scheduleSolo(Subscription $subscription, Price $price, BillingInterval $interval, DateTimeImmutable $at): SubscriptionState
    {
        return $this->answer('scheduleSolo', $this->held ?? throw new LogicException('No scheduled subscription was scripted.'));
    }

    public function keepAgency(Subscription $subscription, Price $price, BillingInterval $interval): SubscriptionState
    {
        return $this->answer('keepAgency', $this->held ?? throw new LogicException('No updated subscription was scripted.'));
    }

    public function cancelAtPeriodEnd(Subscription $subscription): ?SubscriptionState
    {
        return $this->answer('cancelAtPeriodEnd', $this->held);
    }

    public function cancelNow(Subscription $subscription): ?SubscriptionState
    {
        return $this->answer('cancelNow', $this->held);
    }

    public function resume(Subscription $subscription): void
    {
        $this->answer('resume', null);
    }

    public function keepSubscription(Subscription $subscription): void
    {
        $this->answer('keepSubscription', null);
    }

    public function moveSubscription(Subscription $subscription, BillingAccount $to, ?Price $price): void
    {
        $this->answer('moveSubscription', null);
        $this->moved[] = [$subscription->getOrganisation()->getName(), $to->getCurrency(), null === $price ? null : $price->monthly];
    }

    public function subscriptionState(Subscription $subscription): ?SubscriptionState
    {
        return $this->held;
    }

    public function paidSince(Subscription $subscription, DateTimeImmutable $since): bool
    {
        return $this->paid;
    }

    public function undeliveredEvents(): array
    {
        return $this->undelivered;
    }

    public function addTaxId(Subscription $subscription, string $countryCode, string $number): string
    {
        $this->asked[] = 'addTaxId ' . $countryCode . ' ' . $number;

        return match ($this->taxIdAnswer) {
            'rejected' => throw new TaxIdRejected('Not recognised.'),
            'unchecked' => throw new TaxIdUnchecked('No answer.'),
            'fails' => throw new RuntimeException('The connection failed.'),
            default => 'biz_01',
        };
    }

    public function removeTaxId(Subscription $subscription): void
    {
        $this->asked[] = 'removeTaxId';

        if ('fails' === $this->taxIdAnswer) {
            throw new RuntimeException('The connection failed.');
        }
    }

    public function updateContact(BillingAccount $account): void
    {
        $this->answer(__FUNCTION__ . ' ' . $account->getContactEmail(), '');
    }

    public function invoicePdf(string $invoiceRef): string
    {
        $this->asked[] = 'invoicePdf ' . $invoiceRef;

        return $this->pdf ?? throw new RuntimeException('No PDF.');
    }

    public function withTax(string $countryCode, string $currency, array $amounts, ?float $within = null): array
    {
        $this->asked[] = 'withTax';

        return Vec\map($amounts, fn (int $amount): int => Math\div($amount * (100 + $this->taxPercent), 100));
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

    public function refund(Invoice $invoice, ?int $amount, string $reason): string
    {
        throw new LogicException('Nothing here asks for a refund.');
    }

    public function refundsOf(Invoice $invoice): array
    {
        throw new LogicException('Nothing here reads refunds.');
    }
}
