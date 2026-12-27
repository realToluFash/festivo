<?php

declare(strict_types=1);

namespace App\Integrations\Paddle;

use App\Domain\Billing\Model\SubscriptionState;
use App\Enum\BillingInterval;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use DateTimeImmutable;
use Psl\Type;

/** Paddle's subscription entity, as its API and its `subscription.*` events give it, in the shape every adapter normalises into. */
final readonly class PaddleSubscriptions
{
    /**
     * @param bool $billedFromStart true for a subscription Paddle has just begun billing, whose period start is its first period's
     *
     * @return ?SubscriptionState null for a status Soirely has no state for
     */
    public function state(mixed $data, bool $billedFromStart = false, ?DateTimeImmutable $occurredAt = null): ?SubscriptionState
    {
        $subscription = Type\shape([
            'id' => Type\string(),
            'status' => Type\string(),
            'custom_data' => Type\nullable(Type\dict(Type\string(), Type\mixed())),
            'current_billing_period' => Type\nullable(Type\shape([
                'starts_at' => Type\string(),
                'ends_at' => Type\string(),
            ], true)),
            'scheduled_change' => Type\optional(Type\nullable(Type\shape([
                'action' => Type\string(),
                'effective_at' => Type\string(),
            ], true))),
            'items' => Type\optional(Type\vec(Type\shape([
                'price' => Type\shape([
                    'custom_data' => Type\optional(Type\nullable(Type\dict(Type\string(), Type\mixed()))),
                ], true),
            ], true))),
            'billing_cycle' => Type\optional(Type\nullable(Type\shape([
                'interval' => Type\string(),
            ], true))),
        ], true)->coerce($data);

        $status = match ($subscription['status']) {
            'active', 'trialing' => SubscriptionStatus::Active,
            'past_due' => SubscriptionStatus::PastDue,
            // Paddle's dunning ends in a pause, never a cancellation: the organisation is read-only until it pays (sc-3937).
            'paused' => SubscriptionStatus::ReadOnly,
            'canceled' => SubscriptionStatus::Cancelled,
            default => null,
        };
        $plan = Plan::tryFrom(Type\string()->coerce($subscription['custom_data']['plan'] ?? ''));

        if (null === $status || null === $plan) {
            return null;
        }

        $period = $subscription['current_billing_period'];

        $scheduled = $subscription['scheduled_change'] ?? null;
        $cancels = null !== $scheduled && 'cancel' === $scheduled['action'];
        $soloAt = $subscription['custom_data']['solo_at'] ?? null;
        $movesToSolo = Plan::Agency === $plan && \is_string($soloAt) && '' !== $soloAt
            ? new DateTimeImmutable($soloAt)
            : null;
        $periodStart = null === $period ? null : new DateTimeImmutable($period['starts_at']);

        // Paddle bills the Solo item next while the current period still grants Agency.
        if (
            null !== $movesToSolo
            && ((null !== $periodStart && $periodStart >= $movesToSolo)
                || (SubscriptionStatus::PastDue === $status && null !== $occurredAt && $occurredAt >= $movesToSolo))
        ) {
            $plan = Plan::Solo;
            $movesToSolo = null;
        }

        $purchasedPrice = null;

        if (null === $movesToSolo && (Plan::Solo === $plan || Plan::Agency === $plan)) {
            $price = $subscription['items'][0]['price']['custom_data']['purchased_price'] ?? null;

            if (null !== $price) {
                $purchasedPrice = Type\shape([
                    'country' => Type\string(),
                    'currency' => Type\string(),
                    'month' => Type\uint(),
                    'year' => Type\uint(),
                ])->coerce($price);
            }
        }

        return new SubscriptionState(
            SubscriptionSource::Paddle,
            $subscription['id'],
            $plan,
            $status,
            null === $period ? null : new DateTimeImmutable($period['ends_at']),
            null !== $period && $billedFromStart ? new DateTimeImmutable($period['starts_at']) : null,
            BillingInterval::tryFrom($subscription['billing_cycle']['interval'] ?? ''),
            match (true) {
                $cancels => Plan::Free,
                null !== $movesToSolo => Plan::Solo,
                default => null,
            },
            $cancels ? new DateTimeImmutable($scheduled['effective_at']) : $movesToSolo,
            $periodStart,
            purchasedPrice: $purchasedPrice,
        );
    }
}
