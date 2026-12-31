<?php

declare(strict_types=1);

namespace App\Domain\Billing\Model;

use App\Entity\Subscription;
use App\Enum\BillingInterval;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use DateTimeImmutable;
use Psl\Type;

/** A plan an organisation on Free bought while read-only: the provider holds it, and it starts only once a payment of its own is confirmed (sc-220799). */
final readonly class UnconfirmedPurchase
{
    /**
     * @param DateTimeImmutable $since    when the organisation became read-only: only a payment taken from then confirms it
     * @param DateTimeImmutable $boughtAt the provider's time for the first word of it
     */
    public function __construct(
        public SubscriptionState $state,
        public DateTimeImmutable $since,
        public DateTimeImmutable $boughtAt,
    ) {
    }

    public static function of(Subscription $subscription): ?self
    {
        $stored = $subscription->getUnconfirmedPurchase();

        if (null === $stored) {
            return null;
        }

        $held = Type\shape([
            'source' => Type\backed_enum(SubscriptionSource::class),
            'externalRef' => Type\string(),
            'plan' => Type\backed_enum(Plan::class),
            'periodEnd' => Type\nullable(Type\string()),
            'billedFrom' => Type\nullable(Type\string()),
            'interval' => Type\nullable(Type\backed_enum(BillingInterval::class)),
            'scheduledPlan' => Type\nullable(Type\backed_enum(Plan::class)),
            'scheduledAt' => Type\nullable(Type\string()),
            'currentPeriodStart' => Type\nullable(Type\string()),
            'purchasedPrice' => Type\nullable(Type\shape([
                'country' => Type\string(),
                'currency' => Type\string(),
                'month' => Type\uint(),
                'year' => Type\uint(),
            ])),
            'since' => Type\string(),
            'boughtAt' => Type\string(),
        ])->coerce($stored);

        return new self(
            new SubscriptionState(
                $held['source'],
                $held['externalRef'],
                $held['plan'],
                SubscriptionStatus::Active,
                self::instant($held['periodEnd']),
                self::instant($held['billedFrom']),
                $held['interval'],
                $held['scheduledPlan'],
                self::instant($held['scheduledAt']),
                self::instant($held['currentPeriodStart']),
                purchasedPrice: $held['purchasedPrice'],
            ),
            new DateTimeImmutable($held['since']),
            new DateTimeImmutable($held['boughtAt']),
        );
    }

    /** @return array<string, mixed> */
    public function toArray(): array
    {
        return [
            'source' => $this->state->source->value,
            'externalRef' => $this->state->externalRef,
            'plan' => $this->state->plan->value,
            'periodEnd' => $this->state->periodEnd?->format(\DATE_ATOM),
            'billedFrom' => $this->state->billedFrom?->format(\DATE_ATOM),
            'interval' => $this->state->interval?->value,
            'scheduledPlan' => $this->state->scheduledPlan?->value,
            'scheduledAt' => $this->state->scheduledAt?->format(\DATE_ATOM),
            'currentPeriodStart' => $this->state->currentPeriodStart?->format(\DATE_ATOM),
            'purchasedPrice' => $this->state->purchasedPrice,
            'since' => $this->since->format(\DATE_ATOM),
            'boughtAt' => $this->boughtAt->format(\DATE_ATOM),
        ];
    }

    private static function instant(?string $at): ?DateTimeImmutable
    {
        return null === $at ? null : new DateTimeImmutable($at);
    }
}
