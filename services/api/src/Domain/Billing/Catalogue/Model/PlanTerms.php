<?php

declare(strict_types=1);

namespace App\Domain\Billing\Catalogue\Model;

use App\Enum\CatalogueLimit;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\PlanSales;
use LogicException;
use Psl\Iter;

/** What one plan allows, includes, costs and switches on, as one catalogue version holds it (sc-3928). */
final readonly class PlanTerms
{
    /**
     * @param array<string, LimitTerms> $limits     by `CatalogueLimit` value, every one present
     * @param array<string, Price>      $prices     by ISO 4217 code
     * @param list<PlanFeature>         $features
     * @param array<string, Price>      $tierPrices USD prices by tier
     */
    public function __construct(
        public Plan $plan,
        public PlanSales $sales,
        private array $limits,
        private array $prices,
        private array $features,
        /** Whether a plan sold by contract shows "From {price} a month" (sc-3935); a version written before the flag reads as published. */
        public bool $listPricePublished = true,
        /** Null on a plan nobody pays for, and on a version written before sc-3937. */
        public ?NonPayment $nonPayment = null,
        /** The most days ahead Soirely support may end an override on (sc-147454); null on a version written before it, where none can be added. */
        public ?int $supportOverrideDays = null,
        /** Null on a plan staff give no trial of, and on a version written before sc-147457. */
        public ?TrialTerms $trial = null,
        private array $tierPrices = [],
    ) {
    }

    /**
     * These terms with support's overrides applied (sc-147454): a limit gets the higher of the two, so a plan that already gives more keeps it, and a feature is only ever turned on.
     *
     * @param array<string, int<0, max>> $limits   by `CatalogueLimit` value
     * @param list<PlanFeature>          $features
     */
    public function lifted(array $limits, array $features): self
    {
        $lifted = $this->limits;

        foreach ($limits as $limit => $amount) {
            $line = $this->limit(CatalogueLimit::from($limit));
            $planAmount = $line->allowance->amount;

            if (null !== $planAmount && $amount > $planAmount) {
                $lifted[$limit] = new LimitTerms($line->kind, Allowance::of($amount));
            }
        }

        $unlocked = $this->features;

        foreach ($features as $feature) {
            if (!Iter\contains($unlocked, $feature)) {
                $unlocked[] = $feature;
            }
        }

        return new self($this->plan, $this->sales, $lifted, $this->prices, $unlocked, $this->listPricePublished, $this->nonPayment, $this->supportOverrideDays, $this->trial, $this->tierPrices);
    }

    public function limit(CatalogueLimit $limit): LimitTerms
    {
        return $this->limits[$limit->value] ?? throw new LogicException('A catalogue plan lacks ' . $limit->value . '.');
    }

    /** What the plan includes of a kind; one with no line of its own is never included. */
    public function included(?CatalogueLimit $limit): Allowance
    {
        return null === $limit ? Allowance::of(0) : $this->limit($limit)->allowance;
    }

    public function price(string $currency): ?Price
    {
        return $this->prices[$currency] ?? null;
    }

    public function tierPrice(string $tier): ?Price
    {
        return $this->tierPrices[$tier] ?? null;
    }

    /** @return array<string, Price> by ISO 4217 code */
    public function prices(): array
    {
        return $this->prices;
    }

    public function unlocks(PlanFeature $feature): bool
    {
        return Iter\contains($this->features, $feature);
    }

    /** Guest data deletion includes automatic erasure below Enterprise. Its controls are an Enterprise setting (sc-181851). */
    public function unlocksSetting(PlanFeature $feature): bool
    {
        return $this->unlocks($feature)
            && (PlanFeature::GuestDataDeletion !== $feature || Plan::Enterprise === $this->plan);
    }

    /** @return list<PlanFeature> */
    public function features(): array
    {
        return $this->features;
    }
}
