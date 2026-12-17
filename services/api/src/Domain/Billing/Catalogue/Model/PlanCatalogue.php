<?php

declare(strict_types=1);

namespace App\Domain\Billing\Catalogue\Model;

use App\Enum\CatalogueLimit;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use LogicException;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** One published version of the plans half of the catalogue: every plan's terms (sc-3928). */
final readonly class PlanCatalogue
{
    /** @param array<string, PlanTerms> $plans by `Plan` value */
    public function __construct(
        public Uuid $versionId,
        public string $name,
        private array $plans,
    ) {
    }

    /** @return list<Plan> */
    public function plans(): array
    {
        return Vec\filter(Plan::cases(), fn (Plan $plan): bool => Iter\contains_key($this->plans, $plan->value));
    }

    public function plan(Plan $plan): PlanTerms
    {
        return $this->plans[$plan->value] ?? throw new LogicException('A catalogue version lacks the ' . $plan->value . ' plan.');
    }

    public function featureLift(Plan $current, PlanFeature $feature): ?Plan
    {
        return Iter\first(Vec\filter(
            $this->plans(),
            fn (Plan $plan): bool => $current->isBelow($plan) && $this->plan($plan)->unlocksSetting($feature),
        ));
    }

    /** @return ?array{plan: string, allowed: ?int} */
    public function limitLift(Plan $current, CatalogueLimit $limit, int $needed): ?array
    {
        return Iter\first(Vec\filter(
            $this->higherAllowances($current, $limit),
            static fn (array $option): bool => null === $option['allowed'] || $option['allowed'] >= $needed,
        ));
    }

    /** @return list<array{plan: string, allowed: ?int}> */
    public function higherAllowances(Plan $current, CatalogueLimit $limit): array
    {
        return Vec\map(
            Vec\filter($this->plans(), $current->isBelow(...)),
            fn (Plan $plan): array => ['plan' => $plan->value, 'allowed' => $this->plan($plan)->limit($limit)->allowance->amount],
        );
    }
}
