<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Entity\Event;
use App\Enum\CataloguePart;
use App\Enum\EventPhase;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\SubscriptionChangeKind;
use App\Repository\CatalogueVersionRepository;
use App\Repository\EventRepository;
use App\Repository\SubscriptionRepository;
use DateTimeImmutable;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** The plan now, and while the event is live also the plan it began under: a lapse mid-event waits for its end (sc-97). */
final readonly class EventEntitlements
{
    public function __construct(
        private Entitlements $entitlements,
        private SubscriptionRepository $subscriptionRepository,
        private Catalogue $catalogue,
        private CatalogueVersionRepository $catalogueVersionRepository,
        private EventRepository $eventRepository,
        private ClockInterface $clock,
    ) {
    }

    /** @return list<PlanFeature> */
    public function of(Event $event): array
    {
        $now = $this->entitlements->of($event->getOrganisation()->getId())->terms->features();

        if (!$this->isLive($event)) {
            return $now;
        }

        $atStart = $this->termsAt($event->getOrganisation()->getId(), $event->getStartsAt())->features();

        return Vec\concat($now, Vec\filter($atStart, static fn (PlanFeature $feature): bool => !Iter\contains($now, $feature)));
    }

    public function unlocks(Event $event, PlanFeature $feature): bool
    {
        return Iter\contains($this->of($event), $feature);
    }

    /** Whether one of the organisation's live events keeps the feature, for an organisation-wide setting the event depends on. */
    public function heldInOrganisation(Uuid $organisationId, PlanFeature $feature): bool
    {
        return Iter\any(
            $this->eventRepository->findUnderwayIn($organisationId, $this->clock->now()),
            fn (Event $event): bool => $this->isLive($event) && Iter\contains($this->termsAt($organisationId, $event->getStartsAt())->features(), $feature),
        );
    }

    private function termsAt(Uuid $organisationId, DateTimeImmutable $at): PlanTerms
    {
        $subscription = $this->subscriptionRepository->findCurrentOf($organisationId);
        $plan = Plan::tryFrom((string) $this->subscriptionRepository->firstChangeAfter($subscription, SubscriptionChangeKind::Plan, $at)?->getFromValue()) ?? $subscription->getPlan();
        $versionName = $this->subscriptionRepository->firstChangeAfter($subscription, SubscriptionChangeKind::CatalogueVersion, $at)?->getFromValue();
        $version = null === $versionName ? null : $this->catalogueVersionRepository->findOneByName(CataloguePart::Plans, $versionName);

        return (null === $version ? $this->catalogue->soldTo($subscription) : $this->catalogue->plansVersion($version->getId()))->plan($plan);
    }

    private function isLive(Event $event): bool
    {
        $now = $this->clock->now();

        return match (EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now)) {
            EventPhase::HappeningNow => true,
            EventPhase::Paused => $now >= $event->getStartsAt(),
            default => false,
        };
    }
}
