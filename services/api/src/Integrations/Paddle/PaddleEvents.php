<?php

declare(strict_types=1);

namespace App\Integrations\Paddle;

use App\Domain\Billing\Cancellation\CancellationShelf;
use App\Domain\Billing\Contract\ContractPayments;
use App\Domain\Billing\Credits\PackAdjustments;
use App\Domain\Billing\Credits\PackPayments;
use App\Domain\Billing\FirstUsSubscriptionAlert;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\ProviderStates;
use App\Domain\Billing\Refund\RefundSettlements;
use App\Entity\BillingAccount;
use App\Entity\CreditPackAdjustment;
use App\Entity\CreditPackPurchase;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Enum\CreditPackAdjustmentAction;
use App\Enum\PaymentMethodType;
use App\Enum\Plan;
use App\Enum\SubscriptionStatus;
use App\Repository\BillingAccountMoveRepository;
use App\Repository\ContractCardCancelRepository;
use App\Repository\ContractInvoiceRepository;
use App\Repository\SubscriptionRepository;
use Closure;
use DateMalformedStringException;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\LockMode;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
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

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ContractPayments $contractPayments,
        private SubscriptionRepository $subscriptionRepository,
        private ProviderStates $providerStates,
        private PaddleSubscriptions $paddleSubscriptions,
        private PaddleInvoices $paddleInvoices,
        /** @var Closure(): PaddleApi only an adjustment reads Paddle, so a webhook builds none otherwise */
        #[AutowireServiceClosure(PaddleApi::class)]
        private Closure $paddleApi,
        private ClockInterface $clock,
        private PackPayments $packPayments,
        private PackAdjustments $packAdjustments,
        private BillingAccountMoveRepository $billingAccountMoveRepository,
        private RefundSettlements $refundSettlements,
        private ContractCardCancelRepository $contractCardCancelRepository,
        private ContractInvoiceRepository $contractInvoiceRepository,
        private FirstUsSubscriptionAlert $firstUsSubscriptionAlert,
        private CancellationShelf $cancellationShelf,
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

        [$applied, $alertRecorded] = $this->entityManager->wrapInTransaction(function () use ($event, $occurredAt): array {
            $stored = $this->entityManager->getConnection()->executeStatement(
                'INSERT INTO provider_events (event_id, event_type, occurred_at, received_at) VALUES (:id, :type, :occurred, :received) ON CONFLICT (event_id) DO NOTHING',
                ['id' => $event['event_id'], 'type' => $event['event_type'], 'occurred' => $occurredAt, 'received' => $this->clock->now()],
                ['occurred' => Types::DATETIME_IMMUTABLE, 'received' => Types::DATETIME_IMMUTABLE],
            );

            if (0 === $stored) {
                return [false, false];
            }

            if (Iter\contains(self::TRANSACTION_EVENTS, $event['event_type']) && null !== self::contractOf($event['data'])) {
                $this->contractInvoice($event['event_id'], $occurredAt, $event['data']);
            } elseif (Iter\contains(self::SUBSCRIPTION_EVENTS, $event['event_type'])) {
                $this->subscription($event['event_id'], $event['event_type'], $occurredAt, $event['data']);
            } elseif (Iter\contains(self::TRANSACTION_EVENTS, $event['event_type'])) {
                $this->pack($event['event_type'], $occurredAt, $event['data']);

                if ('transaction.completed' === $event['event_type']) {
                    $this->paid($event['event_id'], $occurredAt, $event['data']);
                    $this->paymentMethod($event['data']);
                }

                $this->invoice($event['data']);
            } elseif (Str\starts_with($event['event_type'], 'adjustment.')) {
                $this->adjustment($event['event_id'], $occurredAt, $event['data']);
            }

            $alertRecorded = match ($event['event_type']) {
                'transaction.paid', 'transaction.completed' => $this->recordFirstUsPayment($event['data']),
                default => false,
            };

            return [true, $alertRecorded];
        });

        if ($alertRecorded) {
            $this->firstUsSubscriptionAlert->deliver();
        }

        return $applied;
    }

    private function recordFirstUsPayment(mixed $data): bool
    {
        $transaction = Type\shape([
            'id' => Type\string(),
            'status' => Type\optional(Type\string()),
            'subscription_id' => Type\optional(Type\nullable(Type\string())),
            'origin' => Type\optional(Type\nullable(Type\string())),
            'custom_data' => Type\optional(Type\nullable(Type\dict(Type\string(), Type\mixed()))),
            'payments' => Type\optional(Type\vec(Type\shape([
                'status' => Type\string(),
                'amount' => Type\optional(Type\numeric_string()),
                'captured_at' => Type\optional(Type\nullable(Type\string())),
            ], true))),
        ], true)->coerce($data);
        $custom = $transaction['custom_data'] ?? [];

        if (!Iter\contains(['paid', 'completed'], $transaction['status'] ?? null) || isset($custom['credits']) || 'subscription_payment_method_change' === ($transaction['origin'] ?? null)) {
            return false;
        }

        if (isset($custom['contract_id'])) {
            $organisation = $this->contractInvoiceRepository->findOneByProviderRef($transaction['id'])?->getContract()->getOrganisation();
        } else {
            $subscriptionRef = $transaction['subscription_id'] ?? null;
            if (null === $subscriptionRef || $this->contractCardCancelRepository->isCancelled($subscriptionRef)) {
                return false;
            }

            $subscription = $this->subscriptionOf($subscriptionRef, $data);
            $checkoutPlan = \is_string($custom['plan'] ?? null) ? Plan::tryFrom($custom['plan']) : null;
            $plan = $checkoutPlan ?? $subscription?->getPlan();
            $organisation = null !== $plan && Plan::Free !== $plan ? $subscription?->getOrganisation() : null;
        }

        if (null === $organisation) {
            return false;
        }

        $paymentAt = null;
        foreach ($transaction['payments'] ?? [] as $payment) {
            $capturedAt = $payment['captured_at'] ?? null;
            if ('captured' !== $payment['status'] || (int) ($payment['amount'] ?? '0') <= 0 || null === $capturedAt || '' === $capturedAt) {
                continue;
            }

            try {
                $capture = new DateTimeImmutable($capturedAt);
            } catch (DateMalformedStringException) {
                continue;
            }

            if (null === $paymentAt || $capture < $paymentAt) {
                $paymentAt = $capture;
            }
        }

        return null !== $paymentAt && $this->firstUsSubscriptionAlert->record($organisation, $paymentAt);
    }

    private function subscription(string $eventId, string $type, DateTimeImmutable $occurredAt, mixed $data): void
    {
        $organisationId = self::organisationOf($data);
        $state = $this->paddleSubscriptions->state($data, 'subscription.created' === $type, $occurredAt);

        // Paddle sends `subscription.updated` and `subscription.canceled` for one end, in either order, and applying the first clears the scheduled plan.
        $end = null !== $organisationId && SubscriptionStatus::Cancelled === $state?->status ? $this->end($organisationId, $state->externalRef, $occurredAt, $data) : null;

        // A contract's term took over from it, and it no longer says how the organisation pays (sc-170199).
        if (null === $organisationId || null === $state || $this->contractCardCancelRepository->isCancelled($state->externalRef)) {
            return;
        }

        $subscription = $this->subscriptionRepository->findCurrentOf($organisationId);
        $this->entityManager->refresh($subscription, LockMode::PESSIMISTIC_WRITE);
        $this->providerStates->apply(
            $subscription,
            $state,
            ChangedBy::provider($eventId, $occurredAt),
        );

        if (null !== $end) {
            $this->cancellationShelf->afterPaddle($end);
        }
    }

    /** Kept because the subscription's own row moves on to Free: a cancellation support records later still shows when its plan ended (sc-202823). */
    private function end(Uuid $organisationId, string $subscriptionRef, DateTimeImmutable $occurredAt, mixed $data): ?Organisation
    {
        $cancelledAt = Type\shape(['canceled_at' => Type\optional(Type\nullable(Type\string()))], true)->coerce($data)['canceled_at'] ?? null;
        $at = (null === $cancelledAt ? $occurredAt : new DateTimeImmutable($cancelledAt))->setTimezone(new DateTimeZone('UTC'));
        $subscription = $this->subscriptionRepository->findOneBy(['externalRef' => $subscriptionRef]);
        $due = $subscription?->getScheduledAt();
        $scheduled = $this->contractCardCancelRepository->isCancelled($subscriptionRef)
            || (Plan::Free === $subscription?->getScheduledPlan() && null !== $due && $due <= $at);
        // One statement, because both events can be handled at the same moment: the later waits for the earlier to commit, then finds the end kept.
        $kept = $this->entityManager->getConnection()->executeStatement(
            'INSERT INTO subscription_ends (subscription_ref, ended_at, scheduled) VALUES (:ref, :at, :scheduled) ON CONFLICT (subscription_ref) DO NOTHING',
            ['ref' => $subscriptionRef, 'at' => $at, 'scheduled' => $scheduled],
            ['at' => Types::DATETIME_IMMUTABLE, 'scheduled' => Types::BOOLEAN],
        );

        return 0 === $kept ? null : $this->entityManager->find(Organisation::class, $organisationId);
    }

    /** A pack's transaction is marked by its count (sc-3932): paid or completed adds the credits of the purchase Soirely opened for it, once, and a failed payment is said in the buyer's tab. */
    private function pack(string $type, DateTimeImmutable $occurredAt, mixed $data): void
    {
        $transaction = Type\shape([
            'id' => Type\string(),
            'custom_data' => Type\optional(Type\nullable(Type\shape(['credits' => Type\optional(Type\positive_int())], true))),
        ], true)->coerce($data);

        if (null === ($transaction['custom_data']['credits'] ?? null)) {
            return;
        }

        if ('transaction.paid' === $type || 'transaction.completed' === $type) {
            $this->packPayments->paid($transaction['id'], $occurredAt);
        } elseif ('transaction.payment_failed' === $type) {
            $this->packPayments->failed($transaction['id'], $occurredAt);
        }
    }

    /** A payment-method change Paddle completes at no charge pays nothing (Transactions, `origin`). The organisation's row is held until the invoice is stored, so a subscription event handled at the same moment sees one or the other (sc-220506). */
    private function paid(string $eventId, DateTimeImmutable $occurredAt, mixed $data): void
    {
        $transaction = Type\shape([
            'subscription_id' => Type\optional(Type\nullable(Type\string())),
            'origin' => Type\optional(Type\nullable(Type\string())),
        ], true)->coerce($data);
        $subscriptionRef = $transaction['subscription_id'] ?? null;
        $subscription = null === $subscriptionRef ? null : $this->subscriptionOf($subscriptionRef, $data);

        if (null === $subscription || 'subscription_payment_method_change' === ($transaction['origin'] ?? null) || $this->contractCardCancelRepository->isCancelled($subscriptionRef)) {
            return;
        }

        $this->entityManager->refresh($subscription, LockMode::PESSIMISTIC_WRITE);

        if ($subscription->getExternalRef() !== $subscriptionRef) {
            return;
        }

        $this->providerStates->paid($subscription, ChangedBy::provider($eventId, $occurredAt));
    }

    /** @return bool whether the listed invoice took it */
    private function invoice(mixed $data): bool
    {
        $subscriptionRef = Type\shape(['subscription_id' => Type\optional(Type\nullable(Type\string()))], true)->coerce($data)['subscription_id'] ?? null;
        $subscription = $this->subscriptionOf($subscriptionRef, $data);

        if (null === $subscription || !$this->paddleInvoices->record($this->payerOf($subscription), $data, $subscription->getOrganisation())) {
            return false;
        }

        $this->entityManager->flush();

        return true;
    }

    /** An adjustment carries only its own totals, so the transaction is read again for what is left to pay. */
    private function adjustment(string $eventId, DateTimeImmutable $occurredAt, mixed $data): void
    {
        $adjustment = Type\shape([
            'id' => Type\optional(Type\string()),
            'action' => Type\string(),
            'status' => Type\string(),
            'transaction_id' => Type\string(),
            'totals' => Type\optional(Type\nullable(Type\shape(['total' => Type\optional(Type\numeric_string())], true))),
        ], true)->coerce($data);
        $total = $adjustment['totals']['total'] ?? null;
        $settled = match ($adjustment['status']) {
            'approved' => true,
            'rejected' => false,
            default => null,
        };

        $action = CreditPackAdjustmentAction::tryFrom($adjustment['action']);

        if (null === $action) {
            return;
        }

        if (CreditPackAdjustmentAction::Refund !== $action) {
            if (true === $settled || 'reversed' === $adjustment['status']) {
                $this->packAdjustment($action, $occurredAt, $data, ($this->paddleApi)()->transaction($adjustment['transaction_id']));
            }

            return;
        }

        if (null === $settled) {
            return;
        }

        // One support asked for settles as Paddle says (sc-147456); any refund, theirs or one made in Paddle's dashboard, is read off the transaction below.
        if (isset($adjustment['id'])) {
            $this->refundSettlements->settle($adjustment['id'], $adjustment['transaction_id'], $settled, $occurredAt->setTimezone(new DateTimeZone('UTC')), null === $total ? null : (int) $total);
        }

        if (!$settled) {
            return;
        }

        $transaction = ($this->paddleApi)()->transaction($adjustment['transaction_id']);

        if (null === self::contractOf($transaction)) {
            $this->invoice($transaction);
        } else {
            $this->contractInvoice($eventId, $occurredAt, $transaction);
        }

        $this->packAdjustment($action, $occurredAt, $data, $transaction);
    }

    /** Totals with tax on both sides, in the transaction's currency (Adjustments, `totals.total`; Transactions, `details.totals.total`), and the transaction lines it adjusts (`items.item_id`). Paddle's own reversals can carry negative ones. */
    private function packAdjustment(CreditPackAdjustmentAction $action, DateTimeImmutable $occurredAt, mixed $data, mixed $transaction): void
    {
        $credits = Type\shape([
            'custom_data' => Type\optional(Type\nullable(Type\shape(['credits' => Type\optional(Type\positive_int())], true))),
        ], true)->coerce($transaction)['custom_data']['credits'] ?? null;
        $reference = Type\shape(['transaction_id' => Type\string()], true)->coerce($data)['transaction_id'];

        if (null === $credits && null === $this->entityManager->find(CreditPackPurchase::class, $reference)) {
            return;
        }

        $totals = Type\shape(['total' => Type\int(), 'tax' => Type\int()], true);
        $adjustment = Type\shape(['id' => Type\non_empty_string(), 'status' => Type\string(), 'currency_code' => Type\string(), 'totals' => $totals, 'items' => Type\optional(Type\nullable(Type\vec(Type\shape(['item_id' => Type\optional(Type\nullable(Type\string()))], true))))], true)->coerce($data);
        $paid = Type\shape(['currency_code' => Type\string(), 'details' => Type\shape(['totals' => $totals], true)], true)->coerce($transaction);
        $lines = Vec\map($adjustment['items'] ?? [], static fn (array $item): string => $item['item_id'] ?? '');

        $this->packAdjustments->hear(new CreditPackAdjustment(
            $adjustment['id'],
            $reference,
            $action,
            'reversed' === $adjustment['status'],
            $adjustment['currency_code'],
            Math\abs($adjustment['totals']['total']),
            Math\abs($adjustment['totals']['tax']),
            $paid['currency_code'],
            $paid['details']['totals']['total'],
            $paid['details']['totals']['tax'],
            $occurredAt->setTimezone(new DateTimeZone('UTC')),
            Iter\contains($lines, '') ? [] : $lines,
        ));
    }

    /** A contract's invoice, paid by bank transfer: its listed invoice takes the provider's word, and the standing reads that (sc-118532). What is owed is the balance after any payment (Transactions, `details.totals.balance`). */
    private function contractInvoice(string $eventId, DateTimeImmutable $occurredAt, mixed $data): void
    {
        if (!$this->invoice($data)) {
            return;
        }

        $transaction = Type\shape([
            'id' => Type\string(),
            'details' => Type\optional(Type\nullable(Type\shape([
                'totals' => Type\optional(Type\nullable(Type\shape(['balance' => Type\optional(Type\string())], true))),
            ], true))),
        ], true)->coerce($data);
        $balance = $transaction['details']['totals']['balance'] ?? null;

        $this->contractPayments->apply($transaction['id'], null === $balance ? null : Type\int()->coerce($balance), ChangedBy::provider($eventId, $occurredAt));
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
        $subscription = $this->subscriptionOf($subscriptionRef, $data);

        return null === $subscription ? null : $this->payerOf($subscription);
    }

    /** A join due by now is the joining account's, though the renewal is not carried out yet (sc-3944). */
    private function payerOf(Subscription $subscription): BillingAccount
    {
        $move = $this->billingAccountMoveRepository->findOf($subscription);
        $due = $move?->getDueAt();

        return null !== $move && $move->isJoin() && null !== $due && $due <= $this->clock->now() ? $move->getBillingAccount() : $subscription->getBillingAccount();
    }

    private function subscriptionOf(?string $subscriptionRef, mixed $data): ?Subscription
    {
        $organisationId = self::organisationOf($data);
        $subscription = null === $subscriptionRef ? null : $this->subscriptionRepository->findOneBy(['externalRef' => $subscriptionRef]);

        return $subscription ?? (null === $organisationId ? null : $this->subscriptionRepository->findOneBy(['organisation' => $organisationId]));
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
