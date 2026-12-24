<?php

declare(strict_types=1);

namespace App\Http\Access\Interfaces;

use App\Entity\Event;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use Symfony\Component\Uid\Uuid;

/** Whether an organisation's plan switches a feature on, for a module that shows it differently rather than refusing a route (sc-87). */
interface PlanFeaturesInterface
{
    public function unlocks(Uuid $organisationId, PlanFeature $feature): bool;

    public function availableOn(Uuid $organisationId, PlanFeature $feature): ?Plan;

    /** On one event, which keeps while it is live what the plan held when it began (sc-97). */
    public function unlocksOn(Event $event, PlanFeature $feature): bool;

    /** Whether any of the organisation's live events began under a plan that switched it on (sc-97). */
    public function heldByALiveEvent(Uuid $organisationId, PlanFeature $feature): bool;
}
