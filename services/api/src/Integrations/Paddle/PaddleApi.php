<?php

declare(strict_types=1);

namespace App\Integrations\Paddle;

use App\Domain\Billing\Catalogue\Model\CreditPack;
use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Contract\Exception\InvoiceRefused;
use App\Domain\Billing\Contract\Exception\InvoiceUnread;
use App\Domain\Billing\Contract\Interfaces\InvoiceProviderInterface;
use App\Domain\Billing\Contract\Model\IssuedInvoice;
use App\Domain\Billing\Contract\Model\ProviderInvoice;
use App\Domain\Billing\Contract\Model\ProviderInvoiceState;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Billing\PlanChange\Exception\PaymentRefused;
use App\Domain\Billing\PlanChange\Exception\RenewalInProgress;
use App\Domain\Billing\Refund\Exception\RefundRefused;
use App\Domain\Billing\Refund\Model\ProviderRefund;
use App\Domain\Billing\Tax\Exception\TaxIdRejected;
use App\Domain\Billing\Tax\Exception\TaxIdUnchecked;
use App\Entity\BillingAccount;
use App\Entity\Contract;
use App\Entity\Invoice;
use App\Entity\Subscription;
use App\Enum\BillingInterval;
use App\Enum\InvoiceStatus;
use App\Enum\Plan;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Exception;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use RuntimeException;
use SensitiveParameter;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface as HttpClientException;
use Symfony\Contracts\HttpClient\Exception\TransportExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/** Paddle Billing's API: the sandbox until epic 552 sets production keys. The price is the catalogue's, sent as a non-catalogue item, so Paddle holds no price of its own. */
final readonly class PaddleApi implements PaymentProviderInterface, InvoiceProviderInterface
{
    private const string PAYMENT_DECLINED = 'subscription_payment_declined';

    /** A tax ID's add or remove, every Paddle call in it together, is waited on this long at most: a second inside the screen's 10, so an answer the screen believes is the one that happened (sc-3940). */
    private const int TAX_ID_SECONDS = 9;

    /** Paddle's largest page of transactions: a larger `per_page` is answered with 30, not refused (List transactions). */
    private const int TRANSACTIONS_PAGE = 30;

    /** Paddle's largest page of adjustments (List adjustments, `per_page`). */
    private const int ADJUSTMENTS_PAGE = 50;

    /** A payment with more than 1,000 adjustments, this many pages, is a loop in Paddle's pagination, not a payment. */
    private const int ADJUSTMENTS_PAGES = 20;

    /** A customer with more than 10,020 invoices, this many pages, is a loop in Paddle's pagination, not a customer. */
    private const int TRANSACTIONS_PAGES = 334;

    /** An invoice's PDF is waited on this long at most, its answer included: a second inside the 10 the screen gives Download before it closes the tab (sc-3940). */
    private const int INVOICE_PDF_SECONDS = 9;

    public function __construct(
        private HttpClientInterface $http,
        private EntityManagerInterface $entityManager,
        private PaddleSubscriptions $paddleSubscriptions,
        private PaddleInvoices $paddleInvoices,
        private ClockInterface $clock,
        private string $apiBase,
        #[SensitiveParameter]
        private string $apiKey,
    ) {
    }

    public function checkout(Subscription $subscription, Plan $plan, Price $price, BillingInterval $interval): string
    {
        $account = $subscription->getBillingAccount();
        $customer = $this->customer($account);

        $transaction = $this->call('POST', '/transactions', [
            'customer_id' => $customer,
            'address_id' => $this->address($customer, $account->getCountryCode()),
            ...(null === $account->getProviderTaxRef() ? [] : ['business_id' => $account->getProviderTaxRef()]),
            'currency_code' => $account->getCurrency(),
            'custom_data' => ['organisation_id' => $subscription->getOrganisation()->getId()->toRfc4122(), 'plan' => $plan->value],
            'items' => self::items($plan, $price, $interval, $account->getCurrency(), $account->getCountryCode()),
        ]);

        return Type\shape(['id' => Type\string()], true)->coerce($transaction)['id'];
    }

    public function packCheckout(Subscription $subscription, CreditPack $pack, int $price): string
    {
        $account = $subscription->getBillingAccount();
        $customer = $this->customer($account);

        $transaction = $this->call('POST', '/transactions', [
            'customer_id' => $customer,
            'address_id' => $this->address($customer, $account->getCountryCode()),
            ...(null === $account->getProviderTaxRef() ? [] : ['business_id' => $account->getProviderTaxRef()]),
            'currency_code' => $account->getCurrency(),
            'custom_data' => ['organisation_id' => $subscription->getOrganisation()->getId()->toRfc4122(), 'credits' => $pack->credits],
            'items' => [[
                'quantity' => 1,
                'price' => [
                    'description' => 'credits ' . $pack->credits,
                    'unit_price' => ['amount' => (string) $price, 'currency_code' => $account->getCurrency()],
                    'custom_data' => ['credits' => $pack->credits],
                    'product' => ['name' => 'Soirely credits', 'tax_category' => 'standard'],
                ],
            ]],
        ]);

        return Type\shape(['id' => Type\string()], true)->coerce($transaction)['id'];
    }

    /** A manually-collected transaction, issued at once: Paddle numbers it, taxes it by the account's country and emails it to the customer (Transactions, `collection_mode`). */
    public function issue(Contract $contract, int $amount): IssuedInvoice
    {
        $account = $contract->getBillingAccount();
        $customer = $this->customer($account);
        $billing = ['enable_checkout' => false, 'payment_terms' => ['interval' => 'day', 'frequency' => $contract->getPaymentTerms()->days()]];

        if (null !== $contract->getPurchaseOrder()) {
            $billing['purchase_order_number'] = $contract->getPurchaseOrder();
        }

        $issued = $this->call('POST', '/transactions', [
            'customer_id' => $customer,
            'address_id' => $this->address($customer, $account->getCountryCode()),
            'currency_code' => $contract->getCurrency(),
            'collection_mode' => 'manual',
            'billing_details' => $billing,
            'status' => 'billed',
            'custom_data' => ['organisation_id' => $contract->getOrganisation()->getId()->toRfc4122(), 'contract_id' => $contract->getId()->toRfc4122()],
            'items' => [[
                'quantity' => 1,
                'price' => [
                    'description' => 'enterprise contract ' . $contract->getStartsOn()->format('Y-m-d') . ' to ' . $contract->getEndsOn()->format('Y-m-d'),
                    'unit_price' => ['amount' => (string) $amount, 'currency_code' => $contract->getCurrency()],
                    'product' => ['name' => 'Soirely Enterprise', 'tax_category' => 'standard'],
                ],
            ]],
        ], refusable: true);
        $ref = Type\shape(['id' => Type\string()], true)->coerce($issued)['id'];

        try {
            $transaction = Type\shape([
                'billed_at' => Type\nullable(Type\string()),
                'details' => Type\shape(['totals' => Type\shape(['grand_total' => Type\string()], true)], true),
            ], true)->coerce($issued);

            return new IssuedInvoice(
                $ref,
                Type\int()->coerce($transaction['details']['totals']['grand_total']),
                null === $transaction['billed_at'] ? $this->clock->now() : new DateTimeImmutable($transaction['billed_at']),
                $issued,
            );
        } catch (Exception $unread) {
            throw new InvoiceUnread($ref, $unread);
        }
    }

    /** Paddle's "Cancel an invoice": a billed, manually collected transaction set to `canceled`. */
    public function cancel(string $invoiceRef): void
    {
        $this->call('PATCH', '/transactions/' . \rawurlencode($invoiceRef), ['status' => 'canceled']);
    }

    /** Paddle's "List transactions" for the customer, page by page; it filters on no `custom_data`, so the contract id is read from each. */
    public function invoicesOf(BillingAccount $account): array
    {
        $customer = $account->getProviderCustomerRef();

        if (null === $customer) {
            return [];
        }

        $transaction = Type\shape([
            'id' => Type\string(),
            'status' => Type\string(),
            'custom_data' => Type\optional(Type\nullable(Type\dict(Type\array_key(), Type\mixed()))),
        ], true);

        return Vec\map(
            $this->transactions('customer_id=' . \rawurlencode($customer) . '&collection_mode=manual'),
            static function (mixed $listed) use ($transaction): ProviderInvoice {
                $invoice = $transaction->coerce($listed);
                $contractId = $invoice['custom_data']['contract_id'] ?? null;

                return new ProviderInvoice($invoice['id'], \is_string($contractId) ? $contractId : null, self::invoiceState($invoice['status']), $invoice['status']);
            },
        );
    }

    /** `paid` is the customer's payment taken and `completed` Paddle's own processing done (Transactions, `status`). */
    public function paidSince(Subscription $subscription, DateTimeImmutable $since): bool
    {
        $reference = $subscription->getExternalRef();

        if (null === $reference) {
            return false;
        }

        $transaction = Type\shape([
            'status' => Type\string(),
            'origin' => Type\optional(Type\nullable(Type\string())),
            'billed_at' => Type\optional(Type\nullable(Type\string())),
            'payments' => Type\optional(Type\nullable(Type\vec(Type\shape([
                'status' => Type\optional(Type\string()),
                'captured_at' => Type\optional(Type\nullable(Type\string())),
            ], true)))),
            'details' => Type\optional(Type\nullable(Type\shape([
                'totals' => Type\optional(Type\nullable(Type\shape(['grand_total' => Type\optional(Type\numeric_string())], true))),
                'adjusted_totals' => Type\optional(Type\nullable(Type\shape(['grand_total' => Type\optional(Type\numeric_string())], true))),
            ], true))),
        ], true);

        return Iter\any(
            $this->transactions('subscription_id=' . \rawurlencode($reference) . '&status=paid,completed'),
            static function (mixed $listed) use ($transaction, $since): bool {
                $payment = $transaction->coerce($listed);
                $adjusted = $payment['details']['adjusted_totals']['grand_total'] ?? null;
                $status = PaddleInvoices::statusOf($payment['status'], (int) ($payment['details']['totals']['grand_total'] ?? '0'), null === $adjusted ? null : (int) $adjusted);
                $at = PaddleInvoices::capturedAt($payment['payments'] ?? []) ?? (isset($payment['billed_at']) ? new DateTimeImmutable($payment['billed_at']) : null);

                return InvoiceStatus::Paid === $status && 'subscription_payment_method_change' !== ($payment['origin'] ?? null) && null !== $at && $at >= $since;
            },
        );
    }

    public function list(Contract $contract, IssuedInvoice $issued): void
    {
        $this->paddleInvoices->issued($contract->getBillingAccount(), $issued->source);
    }

    public function pdfUrl(string $invoiceRef): string
    {
        return Type\shape(['url' => Type\string()], true)->coerce($this->call('GET', '/transactions/' . \rawurlencode($invoiceRef) . '/invoice'))['url'];
    }

    public function pdf(string $invoiceRef): ?string
    {
        try {
            $response = $this->http->request('GET', $this->pdfUrl($invoiceRef));

            return 200 === $response->getStatusCode() ? $response->getContent() : null;
        } catch (HttpClientException|RuntimeException|Type\Exception\CoercionException) {
            return null;
        }
    }

    public function paymentMethodUpdate(Subscription $subscription): string
    {
        $transaction = $this->call('GET', $this->subscriptionPath($subscription) . '/update-payment-method-transaction');

        return Type\shape(['id' => Type\string()], true)->coerce($transaction)['id'];
    }

    public function checkoutPreview(
        Subscription $subscription,
        Plan $plan,
        Price $price,
        BillingInterval $interval,
    ): int {
        $account = $subscription->getBillingAccount();
        $preview = $this->call('POST', '/transactions/preview', [
            'currency_code' => $account->getCurrency(),
            'address' => ['country_code' => $account->getCountryCode()],
            'items' => self::items($plan, $price, $interval, $account->getCurrency()),
        ]);

        return (int) Type\shape(['details' => Type\shape(['totals' => Type\shape([
            'grand_total' => Type\numeric_string(),
        ], true)], true)], true)->coerce($preview)['details']['totals']['grand_total'];
    }

    public function yearlyPreview(Subscription $subscription, Plan $plan, Price $price): int
    {
        $preview = $this->call(
            'PATCH',
            $this->subscriptionPath($subscription) . '/preview',
            $this->yearly($subscription, $plan, $price),
        );
        $charge = Type\shape(['immediate_transaction' => Type\shape(['details' => Type\shape(['totals' => Type\shape([
            'grand_total' => Type\numeric_string(),
        ], true)], true)], true)], true)->coerce($preview);

        return (int) $charge['immediate_transaction']['details']['totals']['grand_total'];
    }

    public function switchToYearly(Subscription $subscription, Plan $plan, Price $price): void
    {
        $this->call('PATCH', $this->subscriptionPath($subscription), [
            ...$this->yearly($subscription, $plan, $price),
            'on_payment_failure' => 'prevent_change',
        ]);
    }

    public function paidUpgradePreview(Subscription $subscription, Price $price, BillingInterval $interval): array
    {
        $preview = $this->call(
            'PATCH',
            $this->subscriptionPath($subscription) . '/preview',
            $this->agencyUpgrade($subscription, $price, $interval),
        );

        $transaction = Type\shape(['details' => Type\shape(['totals' => Type\shape([
            'grand_total' => Type\numeric_string(),
            'tax' => Type\numeric_string(),
        ], true)], true)], true);
        $charges = Type\shape([
            'immediate_transaction' => Type\nullable($transaction),
            'next_transaction' => $transaction,
        ], true)->coerce($preview);
        $today = $charges['immediate_transaction']['details']['totals'] ?? null;
        $renewal = $charges['next_transaction']['details']['totals'];
        $due = (int) ($today['grand_total'] ?? 0);
        $next = (int) $renewal['grand_total'];

        return [
            'due' => $due,
            'dueBeforeTax' => Math\maxva(0, $due - (int) ($today['tax'] ?? 0)),
            'next' => $next,
            'nextBeforeTax' => Math\maxva(0, $next - (int) $renewal['tax']),
        ];
    }

    public function scheduleSolo(Subscription $subscription, Price $price, BillingInterval $interval, DateTimeImmutable $at): SubscriptionState
    {
        $updated = $this->call('PATCH', $this->subscriptionPath($subscription), [
            'items' => self::items(Plan::Solo, $price, $interval, $subscription->getBillingAccount()->getCurrency(), $subscription->getBillingAccount()->getCountryCode()),
            'custom_data' => [
                ...self::subscriptionData($subscription, Plan::Agency),
                'solo_at' => $at->format(\DATE_ATOM),
            ],
            'proration_billing_mode' => 'do_not_bill',
        ]);

        return $this->paddleSubscriptions->state($updated) ?? throw new RuntimeException(
            'Paddle returned an unknown subscription state after scheduling Solo.',
        );
    }

    public function keepAgency(Subscription $subscription, Price $price, BillingInterval $interval): SubscriptionState
    {
        $updated = $this->call('PATCH', $this->subscriptionPath($subscription), [
            'items' => self::items(Plan::Agency, $price, $interval, $subscription->getBillingAccount()->getCurrency(), $subscription->getBillingAccount()->getCountryCode()),
            'custom_data' => [...self::subscriptionData($subscription, Plan::Agency), 'solo_at' => null],
            'proration_billing_mode' => 'do_not_bill',
        ]);

        return $this->paddleSubscriptions->state($updated) ?? throw new RuntimeException(
            'Paddle returned an unknown subscription state after keeping Agency.',
        );
    }

    public function cancelAtPeriodEnd(Subscription $subscription): ?SubscriptionState
    {
        return $this->paddleSubscriptions->state($this->call(
            'POST',
            $this->subscriptionPath($subscription) . '/cancel',
            ['effective_from' => 'next_billing_period'],
        ));
    }

    public function cancelNow(Subscription $subscription): ?SubscriptionState
    {
        return $this->paddleSubscriptions->state($this->call(
            'POST',
            $this->subscriptionPath($subscription) . '/cancel',
            ['effective_from' => 'immediately'],
            refusable: true,
        ));
    }

    public function resume(Subscription $subscription): void
    {
        $this->call('POST', $this->subscriptionPath($subscription) . '/resume', ['effective_from' => 'immediately', 'on_resume' => 'start_new_billing_period']);
    }

    public function keepSubscription(Subscription $subscription): void
    {
        $this->call('PATCH', $this->subscriptionPath($subscription), ['scheduled_change' => null]);
    }

    public function moveSubscription(Subscription $subscription, BillingAccount $to, ?Price $price): void
    {
        $customer = $this->customer($to);
        $interval = $subscription->getBillingInterval();
        $plan = Plan::Solo === $subscription->getScheduledPlan() ? Plan::Solo : $subscription->getPlan();
        $keepsPrice = (Plan::Solo === $plan || Plan::Agency === $plan)
            && $to->getCurrency() === $subscription->getBillingAccount()->getCurrency();

        $this->call('PATCH', $this->subscriptionPath($subscription), [
            'customer_id' => $customer,
            'address_id' => $this->address($customer, $to->getCountryCode()),
            'business_id' => $to->getProviderTaxRef(),
            'currency_code' => $to->getCurrency(),
            ...(null === $price || null === $interval || $keepsPrice ? [] : [
                'items' => self::items($plan, $price, $interval, $to->getCurrency(), $to->getCountryCode()),
            ]),
            'proration_billing_mode' => 'do_not_bill',
        ]);
    }

    public function subscriptionState(Subscription $subscription): ?SubscriptionState
    {
        $reference = $subscription->getExternalRef();

        return null === $reference ? null : $this->paddleSubscriptions->state($this->call('GET', '/subscriptions/' . \rawurlencode($reference)), occurredAt: $this->clock->now());
    }

    /** Those whose last attempt was in the day before this nightly run, so each is reported once. Paddle's own retries end within two days of the first (Webhooks, "Retry policy"). */
    public function undeliveredEvents(): array
    {
        $now = $this->clock->now();
        $since = $now->modify('-1 day');
        $path = '/notifications?status=failed&per_page=200&from=' . \rawurlencode($now->modify('-3 days')->format(\DATE_RFC3339));
        $undelivered = [];

        do {
            $page = Type\shape([
                'data' => Type\vec(Type\shape(['id' => Type\string(), 'last_attempt_at' => Type\nullable(Type\string())], true)),
                'meta' => Type\shape(['pagination' => Type\shape(['next' => Type\nullable(Type\string()), 'has_more' => Type\bool()], true)], true),
            ], true)->coerce($this->request('GET', $path));

            foreach ($page['data'] as $notification) {
                if (null !== $notification['last_attempt_at'] && new DateTimeImmutable($notification['last_attempt_at']) >= $since) {
                    $undelivered[] = $notification['id'];
                }
            }

            $next = $page['meta']['pagination']['next'];
            $path = $page['meta']['pagination']['has_more'] && null !== $next ? Str\strip_prefix($next, Str\trim_right($this->apiBase, '/')) : null;
        } while (null !== $path);

        return $undelivered;
    }

    /** Paddle holds a tax ID on a business of the customer's, and a subscription's later invoices carry the business it names (Businesses; Subscriptions, `business_id`). */
    public function addTaxId(Subscription $subscription, string $countryCode, string $number): string
    {
        $until = $this->taxIdDeadline();
        $account = $subscription->getBillingAccount();
        $customer = $this->customer($account, $until);
        $this->address($customer, $countryCode, $until);
        $left = $this->left($until);

        try {
            $response = $this->http->request('POST', $this->url('/customers/' . \rawurlencode($customer) . '/businesses'), [
                'auth_bearer' => $this->key(),
                'timeout' => $left,
                'max_duration' => $left,
                'json' => ['name' => $subscription->getOrganisation()->getName(), 'tax_identifier' => $number],
            ]);
            $status = $response->getStatusCode();
            $body = $response->toArray(false);
        } catch (TransportExceptionInterface) {
            throw new TaxIdUnchecked('Paddle did not answer the tax ID in time.');
        }

        if ($status >= 500 || 429 === $status) {
            throw new TaxIdUnchecked('Paddle could not check the tax ID now (' . $status . ').');
        }

        if ($status >= 400) {
            if (self::refusesTaxId($body)) {
                throw new TaxIdRejected('Paddle does not recognise the tax ID.');
            }

            throw new RuntimeException('Paddle answered the tax ID with ' . $status . '.');
        }

        $business = Type\shape(['data' => Type\shape(['id' => Type\string()], true)], true)->coerce($body)['data']['id'];

        if (null !== $subscription->getExternalRef()) {
            $this->call('PATCH', $this->subscriptionPath($subscription), ['business_id' => $business], until: $until);
        }

        return $business;
    }

    public function removeTaxId(Subscription $subscription): void
    {
        $until = $this->taxIdDeadline();
        $account = $subscription->getBillingAccount();
        $business = $account->getProviderTaxRef();
        $customer = $account->getProviderCustomerRef();

        if (null !== $subscription->getExternalRef()) {
            $this->call('PATCH', $this->subscriptionPath($subscription), ['business_id' => null], until: $until);
        }

        if (null === $business || null === $customer) {
            return;
        }

        try {
            $this->call('PATCH', '/customers/' . \rawurlencode($customer) . '/businesses/' . \rawurlencode($business), ['status' => 'archived'], until: $until);
        } catch (RuntimeException $exception) {
            if (!Str\contains($exception->getMessage(), ' with 404.')) {
                throw $exception;
            }
        }
    }

    /** As its webhooks carry it, for an event that names it without carrying it. */
    public function transaction(string $reference): mixed
    {
        return $this->call('GET', '/transactions/' . \rawurlencode($reference));
    }

    public function updateContact(BillingAccount $account): void
    {
        $customer = $account->getProviderCustomerRef();

        if (null !== $customer) {
            $this->call('PATCH', '/customers/' . \rawurlencode($customer), '' === $account->getContactEmail() ? ['status' => 'archived'] : ['email' => $account->getContactEmail()]);
        }
    }

    public function invoicePdf(string $invoiceRef): string
    {
        return Type\shape(['url' => Type\non_empty_string()], true)->coerce(
            $this->call('GET', '/transactions/' . \rawurlencode($invoiceRef) . '/invoice', within: self::INVOICE_PDF_SECONDS),
        )['url'];
    }

    /** A partial refund names the transaction's items, each up to its own total, in their order (Adjustments, `items`). */
    public function refund(Invoice $invoice, ?int $amount, string $reason): string
    {
        $transaction = $invoice->getProviderRef();
        $body = ['action' => 'refund', 'transaction_id' => $transaction, 'reason' => $reason, 'type' => 'full'];

        if (null !== $amount) {
            $body['type'] = 'partial';
            $body['items'] = $this->refundItems($transaction, $amount);
        }

        try {
            $adjustment = $this->call('POST', '/adjustments', $body, refusable: true);
        } catch (InvoiceRefused $refused) {
            throw new RefundRefused($refused->getMessage(), previous: $refused);
        }

        return Type\shape(['id' => Type\non_empty_string()], true)->coerce($adjustment)['id'];
    }

    /** Paddle's adjustment statuses (developer.paddle.com, Adjustment entity): only approved is refunded, and rejected or reversed never will be. */
    public function refundsOf(Invoice $invoice): array
    {
        $page = Type\shape([
            'data' => Type\vec(Type\shape([
                'id' => Type\non_empty_string(),
                'action' => Type\string(),
                'transaction_id' => Type\optional(Type\nullable(Type\string())),
                'status' => Type\string(),
                'created_at' => Type\non_empty_string(),
                'totals' => Type\shape(['total' => Type\numeric_string()], true),
            ], true)),
            'meta' => Type\optional(Type\shape([
                'pagination' => Type\optional(Type\shape(['next' => Type\optional(Type\nullable(Type\string())), 'has_more' => Type\optional(Type\bool())], true)),
            ], true)),
        ], true);
        $transaction = $invoice->getProviderRef();
        $query = Str\format('transaction_id=%s&action=refund&per_page=%d', \rawurlencode($transaction), self::ADJUSTMENTS_PAGE);
        $refunds = [];

        for ($pages = 1; '' !== $query; ++$pages) {
            if ($pages > self::ADJUSTMENTS_PAGES) {
                throw new RuntimeException('Paddle listed more than ' . self::ADJUSTMENTS_PAGES . ' pages of adjustments for transaction ' . $transaction . '.');
            }

            $answer = $page->coerce($this->request('GET', '/adjustments?' . $query));

            foreach ($answer['data'] as $adjustment) {
                if ('refund' !== $adjustment['action'] || $transaction !== ($adjustment['transaction_id'] ?? null)) {
                    continue;
                }

                $refunds[] = new ProviderRefund($adjustment['id'], (int) $adjustment['totals']['total'], new DateTimeImmutable($adjustment['created_at']), match ($adjustment['status']) {
                    'approved' => true,
                    'rejected', 'reversed' => false,
                    default => null,
                });
            }

            $pagination = $answer['meta']['pagination'] ?? [];
            $query = true === ($pagination['has_more'] ?? false) ? Str\after($pagination['next'] ?? '', '?') ?? '' : '';
        }

        return $refunds;
    }

    /** One preview of each amount as a one-off item, taxed for the account's country as the checkout would tax it. */
    public function withTax(string $countryCode, string $currency, array $amounts, ?float $within = null): array
    {
        if ([] === $amounts) {
            return [];
        }

        $preview = $this->call('POST', '/transactions/preview', [
            'currency_code' => $currency,
            'address' => ['country_code' => $countryCode],
            'items' => Vec\map($amounts, static fn (int $amount): array => [
                'quantity' => 1,
                'price' => [
                    'description' => 'Price shown',
                    'unit_price' => ['amount' => (string) $amount, 'currency_code' => $currency],
                    'product' => ['name' => 'Soirely', 'tax_category' => 'standard'],
                ],
            ]),
        ], within: $within);
        $lines = Type\shape(['details' => Type\shape(['line_items' => Type\vec(Type\shape([
            'totals' => Type\optional(Type\nullable(Type\shape([
                'total' => Type\optional(Type\nullable(Type\numeric_string())),
            ], true))),
        ], true))], true)], true)->coerce($preview)['details']['line_items'];

        if (Iter\count($lines) !== Iter\count($amounts)) {
            throw new RuntimeException('Paddle previewed ' . Iter\count($lines) . ' prices for ' . Iter\count($amounts) . '.');
        }

        return Vec\map($lines, static fn (array $line): ?int => isset($line['totals']['total']) ? (int) $line['totals']['total'] : null);
    }

    /** @return list<array{item_id: string, type: string, amount: string}> */
    private function refundItems(string $transaction, int $amount): array
    {
        $lines = Type\shape(['details' => Type\shape(['line_items' => Type\vec(Type\shape([
            'id' => Type\string(),
            'totals' => Type\shape(['total' => Type\numeric_string()], true),
        ], true))], true)], true)->coerce($this->transaction($transaction))['details']['line_items'];
        $items = [];
        $left = $amount;

        foreach ($lines as $line) {
            $total = (int) $line['totals']['total'];

            if ($left <= 0 || $total <= 0) {
                continue;
            }

            $taken = Math\minva($left, $total);
            $items[] = ['item_id' => $line['id'], 'type' => $taken === $total ? 'full' : 'partial', 'amount' => (string) $taken];
            $left -= $taken;
        }

        if ([] === $items) {
            throw new RefundRefused('Paddle holds no item on transaction ' . $transaction . ' to refund.');
        }

        return $items;
    }

    /**
     * Paddle's "List transactions", every page of it.
     *
     * @return list<mixed>
     */
    private function transactions(string $filter): array
    {
        $page = Type\shape([
            'data' => Type\vec(Type\mixed()),
            'meta' => Type\optional(Type\shape([
                'pagination' => Type\optional(Type\shape(['next' => Type\optional(Type\nullable(Type\string())), 'has_more' => Type\optional(Type\bool())], true)),
            ], true)),
        ], true);
        $query = Str\format('%s&per_page=%d', $filter, self::TRANSACTIONS_PAGE);
        $transactions = [];

        for ($pages = 1; '' !== $query; ++$pages) {
            if ($pages > self::TRANSACTIONS_PAGES) {
                throw new RuntimeException('Paddle listed more than ' . self::TRANSACTIONS_PAGES . ' pages of transactions for one filter.');
            }

            $answer = $page->coerce($this->request('GET', '/transactions?' . $query));
            $transactions = [...$transactions, ...$answer['data']];
            $pagination = $answer['meta']['pagination'] ?? [];
            $query = true === ($pagination['has_more'] ?? false) ? Str\after($pagination['next'] ?? '', '?') ?? '' : '';
        }

        return $transactions;
    }

    /** Paddle's transaction statuses (developer.paddle.com, Transaction entity): only a paid one is past cancelling. */
    private static function invoiceState(string $status): ProviderInvoiceState
    {
        return match ($status) {
            'draft', 'ready', 'billed', 'past_due' => ProviderInvoiceState::Unpaid,
            'canceled' => ProviderInvoiceState::Cancelled,
            'paid', 'completed' => ProviderInvoiceState::Paid,
            default => ProviderInvoiceState::Unknown,
        };
    }

    private function subscriptionPath(Subscription $subscription): string
    {
        return '/subscriptions/'
        . \rawurlencode(
            $subscription->getExternalRef() ?? throw new RuntimeException(
                'The subscription is not paid through the provider.',
            ),
        );
    }

    /** @return array<string, mixed> */
    private function agencyUpgrade(Subscription $subscription, Price $price, BillingInterval $interval): array
    {
        return [
            'items' => self::items(Plan::Agency, $price, $interval, $subscription->getBillingAccount()->getCurrency(), $subscription->getBillingAccount()->getCountryCode()),
            'custom_data' => self::subscriptionData($subscription, Plan::Agency),
            'proration_billing_mode' => 'prorated_immediately',
            'on_payment_failure' => 'prevent_change',
        ];
    }

    /** @return array{organisation_id: string, plan: string} */
    private static function subscriptionData(Subscription $subscription, Plan $plan): array
    {
        return [
            'organisation_id' => $subscription->getOrganisation()->getId()->toRfc4122(),
            'plan' => $plan->value,
        ];
    }

    /** @return array<string, mixed> the year billed from today, what is left of the month taken off it */
    private function yearly(Subscription $subscription, Plan $plan, Price $price): array
    {
        return [
            'items' => self::items(
                $plan,
                $price,
                BillingInterval::Year,
                $subscription->getBillingAccount()->getCurrency(),
                $subscription->getBillingAccount()->getCountryCode(),
            ),
            'proration_billing_mode' => 'prorated_immediately',
        ];
    }

    /** @return list<array<string, mixed>> */
    private static function items(Plan $plan, Price $price, BillingInterval $interval, string $currency, ?string $country = null): array
    {
        $purchase = null !== $country && (Plan::Solo === $plan || Plan::Agency === $plan)
            ? ['custom_data' => ['purchased_price' => ['country' => $country, 'currency' => $currency, 'month' => $price->monthly, 'year' => $price->yearly]]]
            : [];

        return [[
            'quantity' => 1,
            'price' => [
                ...$purchase,
                'description' => $plan->value . ' ' . $interval->value,
                'unit_price' => [
                    'amount' => (string) (BillingInterval::Month === $interval ? $price->monthly : $price->yearly),
                    'currency_code' => $currency,
                ],
                'billing_cycle' => ['interval' => $interval->value, 'frequency' => 1],
                'product' => ['name' => 'Soirely ' . Str\capitalize($plan->value), 'tax_category' => 'standard'],
            ],
        ]];
    }

    private function customer(BillingAccount $account, ?DateTimeImmutable $until = null): string
    {
        $known = $account->getProviderCustomerRef();

        if (null !== $known) {
            return $known;
        }

        $found = Type\vec(Type\shape(['id' => Type\string()], true))->coerce(
            $this->call('GET', '/customers?email=' . \rawurlencode($account->getContactEmail()), until: $until),
        );
        $id = $found[0]['id'] ?? Type\shape(['id' => Type\string()], true)->coerce($this->call('POST', '/customers', ['email' => $account->getContactEmail()], until: $until))['id'];

        $account->setProviderCustomerRef($id);
        $this->entityManager->flush();

        return $id;
    }

    /** Tax is worked out from the country Soirely holds for the account, not one the buyer types into the checkout. */
    private function address(string $customer, string $countryCode, ?DateTimeImmutable $until = null): string
    {
        $path = '/customers/' . \rawurlencode($customer) . '/addresses';
        $addresses = Type\vec(Type\shape(['id' => Type\string(), 'country_code' => Type\string()], true))->coerce($this->call('GET', $path . '?status=active', until: $until));

        foreach ($addresses as $address) {
            if ($countryCode === $address['country_code']) {
                return $address['id'];
            }
        }

        return Type\shape(['id' => Type\string()], true)->coerce($this->call('POST', $path, ['country_code' => $countryCode], until: $until))['id'];
    }

    /** Paddle's answer to a number it does not accept: its field error on `tax_identifier`, or a code naming the tax identifier (developer.paddle.com/errors). */
    private static function refusesTaxId(mixed $body): bool
    {
        $error = Type\shape(['error' => Type\optional(Type\shape([
            'code' => Type\optional(Type\string()),
            'errors' => Type\optional(Type\vec(Type\shape(['field' => Type\string()], true))),
        ], true))], true)->coerce($body)['error'] ?? [];

        return Str\contains($error['code'] ?? '', 'tax_identifier')
            || Iter\any($error['errors'] ?? [], static fn (array $field): bool => 'tax_identifier' === $field['field']);
    }

    private function taxIdDeadline(): DateTimeImmutable
    {
        return $this->clock->now()->modify('+' . self::TAX_ID_SECONDS . ' seconds');
    }

    private function left(DateTimeImmutable $until): float
    {
        $left = Type\float()->coerce($until->format('U.u')) - Type\float()->coerce($this->clock->now()->format('U.u'));

        if ($left <= 0.0) {
            throw new TaxIdUnchecked('Paddle took the tax ID\'s ' . self::TAX_ID_SECONDS . ' seconds.');
        }

        return $left;
    }

    private function url(string $path): string
    {
        return Str\trim_right($this->apiBase, '/') . $path;
    }

    private function key(): string
    {
        if ('' === $this->apiKey) {
            throw new RuntimeException('PADDLE_API_KEY is not set.');
        }

        return $this->apiKey;
    }

    /** Paddle's own sentence for what was wrong, and each field it names (developer.paddle.com/errors). */
    private static function errorDetail(mixed $body): ?string
    {
        $error = Type\shape(['error' => Type\optional(Type\shape([
            'detail' => Type\optional(Type\string()),
            'errors' => Type\optional(Type\vec(Type\shape(['field' => Type\string(), 'message' => Type\string()], true))),
        ], true))], true)->coerce($body)['error'] ?? null;

        if (null === $error || !isset($error['detail'])) {
            return null;
        }

        $fields = Vec\map($error['errors'] ?? [], static fn (array $field): string => $field['field'] . ': ' . $field['message']);

        return [] === $fields ? $error['detail'] : $error['detail'] . ' (' . Str\join($fields, '; ') . ')';
    }

    private static function errorCode(mixed $body): ?string
    {
        return
            Type\shape(['error' => Type\optional(Type\shape([
                'code' => Type\optional(Type\string()),
            ], true))], true)->coerce($body)['error']['code'] ?? null
        ;
    }

    /**
     * @param ?array<string, mixed> $body
     * @param bool                  $refusable a request Paddle may turn down for a reason staff can act on, thrown as InvoiceRefused
     * @param ?DateTimeImmutable    $until     a tax ID's budget: the call gets what is left of it, and none left or no answer in it is TaxIdUnchecked
     * @param ?float                $within    the seconds the whole call may take, its answer included, where the idle timeout alone would let a trickling answer run on
     */
    private function call(string $method, string $path, ?array $body = null, bool $refusable = false, ?DateTimeImmutable $until = null, ?float $within = null): mixed
    {
        return Type\shape(['data' => Type\mixed()], true)->coerce($this->request($method, $path, $body, $refusable, $until, $within))['data'];
    }

    /**
     * @param ?array<string, mixed> $body
     *
     * @return array<array-key, mixed>
     */
    private function request(string $method, string $path, ?array $body = null, bool $refusable = false, ?DateTimeImmutable $until = null, ?float $within = null): array
    {
        if ('' === $this->apiKey) {
            throw new RuntimeException('PADDLE_API_KEY is not set.');
        }

        $options = ['auth_bearer' => $this->apiKey, 'timeout' => 10];

        $within = null === $until ? $within : $this->left($until);

        if (null !== $within) {
            $options['timeout'] = $within;
            $options['max_duration'] = $within;
        }

        if (null !== $body) {
            $options['json'] = $body;
        }

        // The query can carry the billing contact's email, and whatever is thrown here is logged.
        $endpoint = Str\before($path, '?') ?? $path;

        try {
            $response = $this->http->request($method, Str\trim_right($this->apiBase, '/') . $path, $options);
            $status = $response->getStatusCode();

            // Paddle's code for a charge on the saved payment method that did not go through (developer.paddle.com/errors).
            if (
                $status >= 400
                && $status < 500
                && self::PAYMENT_DECLINED === self::errorCode($response->toArray(false))
            ) {
                throw new PaymentRefused('Paddle refused the charge on ' . $endpoint . '.');
            }

            if (409 === $status && Iter\contains(
                ['subscription_locked_renewal', 'subscription_locked_processing'],
                self::errorCode($response->toArray(false)),
            )) {
                throw new RenewalInProgress('Paddle is processing the renewal.');
            }

            if ($refusable && $status >= 400 && $status < 500) {
                throw new InvoiceRefused(self::errorDetail($response->toArray(false)) ?? 'Paddle answered ' . $endpoint . ' with ' . $status . '.');
            }

            if ($status >= 300) {
                throw new RuntimeException('Paddle answered ' . $endpoint . ' with ' . $status . '.');
            }

            return $response->toArray();
        } catch (TransportExceptionInterface $exception) {
            if (null !== $until) {
                throw new TaxIdUnchecked('Paddle did not answer ' . $endpoint . ' in the tax ID\'s time.', previous: $exception);
            }

            throw new RuntimeException('Paddle could not be reached on ' . $endpoint . '.');
        } catch (HttpClientException) {
            throw new RuntimeException('Paddle could not be reached on ' . $endpoint . '.');
        }
    }
}
