<?php

declare(strict_types=1);

namespace App\Domain\Enquiry;

use App\Entity\Event;
use App\Entity\User;
use App\Enum\PlanFeature;
use App\Http\Access\Interfaces\PlanFeaturesInterface;
use App\Repository\EnquiryRepository;
use App\Repository\MembershipRepository;

/** The enquiry an event was made from, for the Overview's From an enquiry line (sc-31232): only to someone who sees that enquiry, and nothing off a plan with Enquiries, where the event itself stays as it is. */
final readonly class EnquiryOrigin
{
    public function __construct(
        private EnquiryRepository $enquiryRepository,
        private MembershipRepository $membershipRepository,
        private EnquiryViewers $enquiryViewers,
        private PlanFeaturesInterface $planFeatures,
    ) {
    }

    /** @return ?array{id: string, clientName: ?string} */
    public function of(Event $event, User $user): ?array
    {
        $enquiry = $this->enquiryRepository->findOneBy(['event' => $event]);
        $organisation = $event->getOrganisation();

        if (null === $enquiry
            || null === $this->membershipRepository->findActive($user, $organisation->getId())
            || !$this->planFeatures->unlocks($organisation->getId(), PlanFeature::Enquiries)
            || !$this->enquiryViewers->of($organisation, $user)->sees($enquiry)) {
            return null;
        }

        return ['id' => $enquiry->getId()->toRfc4122(), 'clientName' => $enquiry->getClientName()];
    }
}
