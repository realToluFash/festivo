<?php

declare(strict_types=1);

namespace App\Domain\Billing\Catalogue\Model;

use App\Enum\Plan;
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
}
