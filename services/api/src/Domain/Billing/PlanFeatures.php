<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Entity\Event;
use App\Enum\PlanFeature;
use App\Http\Access\Interfaces\PlanFeaturesInterface;
use Symfony\Component\Uid\Uuid;

final readonly class PlanFeatures implements PlanFeaturesInterface
{
    public function __construct(
        private Entitlements $entitlements,
        private EventEntitlements $eventEntitlements,
    ) {
    }

    public function unlocks(Uuid $organisationId, PlanFeature $feature): bool
    {
        return $this->entitlements->of($organisationId)->unlocks($feature);
    }

    public function unlocksOn(Event $event, PlanFeature $feature): bool
    {
        return $this->eventEntitlements->unlocks($event, $feature);
    }

    public function heldByALiveEvent(Uuid $organisationId, PlanFeature $feature): bool
    {
        return $this->eventEntitlements->heldInOrganisation($organisationId, $feature);
    }
}
