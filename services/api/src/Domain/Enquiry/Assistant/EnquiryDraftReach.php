<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Assistant;

use App\AI\Tool\ToolScope;
use App\Domain\Enquiry\EnquiryViewers;
use App\Entity\Enquiry;
use App\Enum\PlanFeature;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Interfaces\PlanFeaturesInterface;
use App\Http\Exception\ApiException;
use App\Repository\EnquiryNoteRepository;
use App\Repository\OrganisationRepository;
use Symfony\Component\Uid\Uuid;

/** An enquiry the assistant drafts an event from, and the notes it sends, reached as Create event reaches it: 404 to whoever cannot read it, and 403 to a Member who can, before anything is sent to the model (sc-31233). */
final readonly class EnquiryDraftReach
{
    public function __construct(
        private OrganisationRepository $organisationRepository,
        private EnquiryViewers $enquiryViewers,
        private MembershipDirectoryInterface $membershipDirectory,
        private EnquiryNoteRepository $enquiryNoteRepository,
        private PlanFeaturesInterface $planFeatures,
    ) {
    }

    public function enquiry(ToolScope $scope, Uuid $enquiryId): Enquiry
    {
        $organisation = null === $scope->eventId ? $this->organisationRepository->find($scope->organisationId) : null;
        $organisation ?? throw ApiException::notFound('access.not_found');
        $viewer = $this->enquiryViewers->of($organisation, $scope->user);
        $grants = $this->membershipDirectory->grantsIn($scope->user, $scope->organisationId) ?? throw ApiException::notFound('access.not_found');
        if (!$grants->unlocks(PlanFeature::Enquiries)) {
            throw ApiException::planRequired(PlanFeature::Enquiries, $this->planFeatures->availableOn($scope->organisationId, PlanFeature::Enquiries));
        }
        $enquiry = $this->enquiryViewers->enquiry($organisation, $viewer, $enquiryId->toRfc4122());

        return $viewer->manages ? $enquiry : throw ApiException::forbidden('enquiries.create_event_refused');
    }

    public function notes(Enquiry $enquiry): SentNotes
    {
        return SentNotes::of($this->enquiryNoteRepository->findOn($enquiry));
    }
}
