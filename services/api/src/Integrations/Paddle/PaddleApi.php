<?php

declare(strict_types=1);

namespace App\Integrations\Paddle;

use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Billing\PlanChange\Exception\PaymentRefused;
use App\Entity\Subscription;
use App\Enum\BillingInterval;
use App\Enum\Plan;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;
use Psl\Type;
use Psr\Clock\ClockInterface;
use RuntimeException;
use SensitiveParameter;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface as HttpClientException;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/** Paddle Billing's API: the sandbox until epic 552 sets production keys. The price is the catalogue's, sent as a non-catalogue item, so Paddle holds no price of its own. */
final readonly class PaddleApi implements PaymentProviderInterface
{
    private const string PAYMENT_DECLINED = 'subscription_payment_declined';

    public function __construct(
        private HttpClientInterface $http,
        private EntityManagerInterface $entityManager,
        private PaddleSubscriptions $paddleSubscriptions,
        private ClockInterface $clock,
        private string $apiBase,
        #[SensitiveParameter]
        private string $apiKey,
    ) {
    }

    public function checkout(Subscription $subscription, Plan $plan, Price $price, BillingInterval $interval): string
    {
        $account = $subscription->getBillingAccount();
        $customer = $this->customer($subscription);

        $transaction = $this->call('POST', '/transactions', [
            'customer_id' => $customer,
            'address_id' => $this->address($customer, $account->getCountryCode()),
            'currency_code' => $account->getCurrency(),
            'custom_data' => ['organisation_id' => $subscription->getOrganisation()->getId()->toRfc4122(), 'plan' => $plan->value],
            'items' => self::items($plan, $price, $interval, $account->getCurrency()),
        ]);

        return Type\shape(['id' => Type\string()], true)->coerce($transaction)['id'];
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
        ));
    }

    public function resume(Subscription $subscription): ?SubscriptionState
    {
        return $this->paddleSubscriptions->state($this->call(
            'POST',
            $this->subscriptionPath($subscription) . '/resume',
            ['effective_from' => 'immediately', 'on_resume' => 'start_new_billing_period'],
        ));
    }

    public function keepSubscription(Subscription $subscription): void
    {
        $this->call('PATCH', $this->subscriptionPath($subscription), ['scheduled_change' => null]);
    }

    public function subscriptionState(Subscription $subscription): ?SubscriptionState
    {
        $reference = $subscription->getExternalRef();

        return null === $reference ? null : $this->paddleSubscriptions->state($this->call('GET', '/subscriptions/' . \rawurlencode($reference)));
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

    private function subscriptionPath(Subscription $subscription): string
    {
        return '/subscriptions/'
        . \rawurlencode(
            $subscription->getExternalRef() ?? throw new RuntimeException(
                'The subscription is not paid through the provider.',
            ),
        );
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
            ),
            'proration_billing_mode' => 'prorated_immediately',
        ];
    }

    /** @return list<array<string, mixed>> */
    private static function items(Plan $plan, Price $price, BillingInterval $interval, string $currency): array
    {
        return [[
            'quantity' => 1,
            'price' => [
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

    private function customer(Subscription $subscription): string
    {
        $account = $subscription->getBillingAccount();
        $known = $account->getProviderCustomerRef();

        if (null !== $known) {
            return $known;
        }

        $found = Type\vec(Type\shape(['id' => Type\string()], true))->coerce(
            $this->call('GET', '/customers?email=' . \rawurlencode($account->getContactEmail())),
        );
        $id = $found[0]['id'] ?? Type\shape(['id' => Type\string()], true)->coerce($this->call('POST', '/customers', ['email' => $account->getContactEmail()]))['id'];

        $account->setProviderCustomerRef($id);
        $this->entityManager->flush();

        return $id;
    }

    /** Tax is worked out from the country Soirely holds for the account, not one the buyer types into the checkout. */
    private function address(string $customer, string $countryCode): string
    {
        $path = '/customers/' . \rawurlencode($customer) . '/addresses';
        $addresses = Type\vec(Type\shape(['id' => Type\string(), 'country_code' => Type\string()], true))->coerce($this->call('GET', $path . '?status=active'));

        foreach ($addresses as $address) {
            if ($countryCode === $address['country_code']) {
                return $address['id'];
            }
        }

        return Type\shape(['id' => Type\string()], true)->coerce($this->call('POST', $path, ['country_code' => $countryCode]))['id'];
    }

    private static function errorCode(mixed $body): ?string
    {
        return
            Type\shape(['error' => Type\optional(Type\shape([
                'code' => Type\optional(Type\string()),
            ], true))], true)->coerce($body)['error']['code'] ?? null
        ;
    }

    /** @param ?array<string, mixed> $body */
    private function call(string $method, string $path, ?array $body = null): mixed
    {
        return Type\shape(['data' => Type\mixed()], true)->coerce($this->request($method, $path, $body))['data'];
    }

    /**
     * @param ?array<string, mixed> $body
     *
     * @return array<array-key, mixed>
     */
    private function request(string $method, string $path, ?array $body = null): array
    {
        if ('' === $this->apiKey) {
            throw new RuntimeException('PADDLE_API_KEY is not set.');
        }

        $options = ['auth_bearer' => $this->apiKey, 'timeout' => 10];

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

            if ($status >= 300) {
                throw new RuntimeException('Paddle answered ' . $endpoint . ' with ' . $status . '.');
            }

            return $response->toArray();
        } catch (HttpClientException) {
            throw new RuntimeException('Paddle could not be reached on ' . $endpoint . '.');
        }
    }
}
