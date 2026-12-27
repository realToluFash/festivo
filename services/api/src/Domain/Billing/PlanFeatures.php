<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Entity\Event;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Http\Access\Interfaces\PlanFeaturesInterface;
use App\Repository\SubscriptionRepository;
use Symfony\Component\Uid\Uuid;

final readonly class PlanFeatures implements PlanFeaturesInterface
{
    public function __construct(
        private Entitlements $entitlements,
        private EventEntitlements $eventEntitlements,
        private SubscriptionRepository $subscriptions,
        private Catalogue $catalogue,
    ) {
    }

    public function unlocks(Uuid $organisationId, PlanFeature $feature): bool
    {
        return $this->entitlements->of($organisationId)->unlocks($feature);
    }

    public function availableOn(Uuid $organisationId, PlanFeature $feature): ?Plan
    {
        if (!match ($feature) {
            PlanFeature::Margin, PlanFeature::Enquiries, PlanFeature::Branding,
            PlanFeature::EmailDomains, PlanFeature::AuditLog, PlanFeature::Api, PlanFeature::GuestDataDeletion => true,
            default => false,
        }) {
            return null;
        }

        $subscription = $this->subscriptions->findCurrentOf($organisationId);

        return $this->catalogue->soldTo($subscription)->featureLift($subscription->getPlan(), $feature);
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
