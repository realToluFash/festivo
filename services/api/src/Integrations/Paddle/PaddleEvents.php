<?php

declare(strict_types=1);

namespace App\Integrations\Paddle;

use App\Domain\Billing\Contract\ContractPayments;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\ProviderStates;
use App\Entity\BillingAccount;
use App\Enum\ContractInvoiceStatus;
use App\Enum\PaymentMethodType;
use App\Repository\SubscriptionRepository;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;
use Symfony\Component\Uid\Uuid;

/** Its id is stored in the same transaction as what it changes, so a repeat changes nothing and a failed event leaves nothing for the retry to trip over. */
final readonly class PaddleEvents
{
    private const array SUBSCRIPTION_EVENTS = [
        'subscription.created',
        'subscription.activated',
        'subscription.updated',
        'subscription.past_due',
        'subscription.paused',
        'subscription.canceled',
        'subscription.resumed',
    ];

    /** Each changes what Tax and invoices lists (sc-3940). */
    private const array TRANSACTION_EVENTS = [
        'transaction.billed',
        'transaction.paid',
        'transaction.completed',
        'transaction.past_due',
        'transaction.payment_failed',
        'transaction.canceled',
        'transaction.updated',
    ];

    /** A contract's invoice moves through these; its status in the data says where it now is (Transactions, `status`). */
    private const array CONTRACT_INVOICE_EVENTS = [
        'transaction.billed',
        'transaction.updated',
        'transaction.past_due',
        'transaction.paid',
        'transaction.completed',
    ];

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ContractPayments $contractPayments,
        private SubscriptionRepository $subscriptionRepository,
        private ProviderStates $providerStates,
        private PaddleSubscriptions $paddleSubscriptions,
        private PaddleInvoices $paddleInvoices,
        /** @var Closure(): PaddleApi only a refund reads Paddle, so a webhook builds none otherwise */
        #[AutowireServiceClosure(PaddleApi::class)]
        private Closure $paddleApi,
        private ClockInterface $clock,
    ) {
    }

    /** @return bool false for an event id already applied */
    public function receive(mixed $payload): bool
    {
        $event = Type\shape([
            'event_id' => Type\string(),
            'event_type' => Type\string(),
            'occurred_at' => Type\string(),
            'data' => Type\mixed(),
        ], true)->coerce($payload);
        $occurredAt = new DateTimeImmutable($event['occurred_at']);

        return $this->entityManager->wrapInTransaction(function () use ($event, $occurredAt): bool {
            $stored = $this->entityManager->getConnection()->executeStatement(
                'INSERT INTO provider_events (event_id, event_type, occurred_at, received_at) VALUES (:id, :type, :occurred, :received) ON CONFLICT (event_id) DO NOTHING',
                ['id' => $event['event_id'], 'type' => $event['event_type'], 'occurred' => $occurredAt, 'received' => $this->clock->now()],
                ['occurred' => Types::DATETIME_IMMUTABLE, 'received' => Types::DATETIME_IMMUTABLE],
            );

            if (0 === $stored) {
                return false;
            }

            if (Iter\contains(self::CONTRACT_INVOICE_EVENTS, $event['event_type']) && null !== self::contractOf($event['data'])) {
                $this->contractInvoice($event['event_id'], $occurredAt, $event['data']);
            } elseif (Iter\contains(self::SUBSCRIPTION_EVENTS, $event['event_type'])) {
                $this->subscription($event['event_id'], $event['event_type'], $occurredAt, $event['data']);
            } elseif (Iter\contains(self::TRANSACTION_EVENTS, $event['event_type'])) {
                if ('transaction.completed' === $event['event_type']) {
                    $this->paymentMethod($event['data']);
                    $this->paid($event['event_id'], $occurredAt, $event['data']);
                }

                $this->invoice($event['data']);
            } elseif (Str\starts_with($event['event_type'], 'adjustment.')) {
                $this->refund($event['data']);
            }

            return true;
        });
    }

    private function subscription(string $eventId, string $type, DateTimeImmutable $occurredAt, mixed $data): void
    {
        $organisationId = self::organisationOf($data);
        $state = $this->paddleSubscriptions->state($data, 'subscription.created' === $type);

        if (null === $organisationId || null === $state) {
            return;
        }

        $this->providerStates->apply(
            $this->subscriptionRepository->findCurrentOf($organisationId),
            $state,
            ChangedBy::provider($eventId, $occurredAt),
        );
    }

    /** A payment-method change Paddle completes at no charge pays nothing (Transactions, `origin`). */
    private function paid(string $eventId, DateTimeImmutable $occurredAt, mixed $data): void
    {
        $transaction = Type\shape([
            'subscription_id' => Type\optional(Type\nullable(Type\string())),
            'origin' => Type\optional(Type\nullable(Type\string())),
        ], true)->coerce($data);
        $subscriptionRef = $transaction['subscription_id'] ?? null;
        $subscription = null === $subscriptionRef ? null : $this->subscriptionRepository->findOneBy(['externalRef' => $subscriptionRef]);

        if (null === $subscription || 'subscription_payment_method_change' === ($transaction['origin'] ?? null)) {
            return;
        }

        $this->providerStates->paid($subscription, ChangedBy::provider($eventId, $occurredAt));
    }

    private function invoice(mixed $data): void
    {
        $subscriptionRef = Type\shape(['subscription_id' => Type\optional(Type\nullable(Type\string()))], true)->coerce($data)['subscription_id'] ?? null;
        $account = $this->accountOf($subscriptionRef, $data);

        if (null !== $account) {
            $this->paddleInvoices->record($account, $data);
            $this->entityManager->flush();
        }
    }

    /** An adjustment carries only its own totals, so the transaction is read again for what is left to pay. */
    private function refund(mixed $data): void
    {
        $adjustment = Type\shape([
            'action' => Type\string(),
            'status' => Type\string(),
            'transaction_id' => Type\string(),
        ], true)->coerce($data);

        if ('refund' !== $adjustment['action'] || 'approved' !== $adjustment['status']) {
            return;
        }

        $transaction = ($this->paddleApi)()->transaction($adjustment['transaction_id']);

        if (null === self::contractOf($transaction)) {
            $this->invoice($transaction);
        }
    }

    /** A contract's invoice, paid by bank transfer: what it says is owed is the balance after any payment (Transactions, `details.totals.balance`). */
    private function contractInvoice(string $eventId, DateTimeImmutable $occurredAt, mixed $data): void
    {
        $transaction = Type\shape([
            'id' => Type\string(),
            'status' => Type\string(),
            'details' => Type\optional(Type\nullable(Type\shape([
                'totals' => Type\optional(Type\nullable(Type\shape(['balance' => Type\optional(Type\string())], true))),
            ], true))),
        ], true)->coerce($data);
        $status = match ($transaction['status']) {
            'billed' => ContractInvoiceStatus::Due,
            'past_due' => ContractInvoiceStatus::PastDue,
            'paid', 'completed' => ContractInvoiceStatus::Paid,
            default => null,
        };
        $balance = $transaction['details']['totals']['balance'] ?? null;

        if (null !== $status) {
            $this->contractPayments->apply($transaction['id'], $status, null === $balance ? null : Type\int()->coerce($balance), $eventId, $occurredAt);
        }
    }

    private static function contractOf(mixed $data): ?string
    {
        return Type\shape([
            'custom_data' => Type\optional(Type\nullable(Type\shape(['contract_id' => Type\optional(Type\string())], true))),
        ], true)->coerce($data)['custom_data']['contract_id'] ?? null;
    }

    private static function organisationOf(mixed $data): ?Uuid
    {
        $organisationId = Type\shape([
            'custom_data' => Type\optional(Type\nullable(Type\shape(['organisation_id' => Type\optional(Type\string())], true))),
        ], true)->coerce($data)['custom_data']['organisation_id'] ?? null;

        return null !== $organisationId && Uuid::isValid($organisationId) ? Uuid::fromString($organisationId) : null;
    }

    /** By the transaction's own subscription or organisation, never its customer: one founder's email is the customer of each organisation they found. */
    private function accountOf(?string $subscriptionRef, mixed $data): ?BillingAccount
    {
        $organisationId = self::organisationOf($data);
        $subscription = null === $subscriptionRef ? null : $this->subscriptionRepository->findOneBy(['externalRef' => $subscriptionRef]);
        $subscription ??= null === $organisationId ? null : $this->subscriptionRepository->findOneBy(['organisation' => $organisationId]);

        return $subscription?->getBillingAccount();
    }

    /** Paddle gives a card's details only for a card, and a wallet's name alone (Transactions, `payments[].method_details`). */
    private function paymentMethod(mixed $data): void
    {
        $transaction = Type\shape([
            'subscription_id' => Type\optional(Type\nullable(Type\string())),
            'payments' => Type\optional(Type\vec(Type\shape([
                'status' => Type\string(),
                'method_details' => Type\optional(Type\nullable(Type\shape([
                    'type' => Type\string(),
                    'card' => Type\optional(Type\nullable(Type\shape([
                        'type' => Type\string(),
                        'last4' => Type\string(),
                        'expiry_month' => Type\int(),
                        'expiry_year' => Type\int(),
                    ], true))),
                ], true))),
            ], true))),
        ], true)->coerce($data);

        $account = $this->accountOf($transaction['subscription_id'] ?? null, $data);
        $details = null;

        foreach ($transaction['payments'] ?? [] as $payment) {
            if ('captured' === $payment['status'] && null !== ($payment['method_details'] ?? null)) {
                $details = $payment['method_details'];
                break;
            }
        }

        if (null === $account || null === $details) {
            return;
        }

        $type = match ($details['type']) {
            'card' => PaymentMethodType::Card,
            'paypal' => PaymentMethodType::PayPal,
            'apple_pay' => PaymentMethodType::ApplePay,
            'google_pay' => PaymentMethodType::GooglePay,
            default => PaymentMethodType::Other,
        };
        $card = PaymentMethodType::Card === $type ? ($details['card'] ?? null) : null;

        if (null === $card) {
            $account->setPaymentMethod($type);
        } else {
            $account->setPaymentMethod($type, 'unknown' === $card['type'] ? null : Str\slice($card['type'], 0, 20), Str\slice($card['last4'], 0, 4), $card['expiry_month'], $card['expiry_year']);
        }
        $this->entityManager->flush();
    }
}
