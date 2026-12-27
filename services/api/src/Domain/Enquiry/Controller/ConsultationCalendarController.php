<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Controller;

use App\Domain\Enquiry\EnquiryViewers;
use App\Entity\Consultation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\PlanFeature;
use App\Http\Access\Interfaces\PlanFeaturesInterface;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Repository\ConsultationRepository;
use App\Repository\OrganisationRepository;
use DateTimeInterface;
use DateTimeZone;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/** The consultations the Calendar shows one member (sc-31228): those they may see, none cancelled, and none at all off a plan with enquiries, so the Calendar asks on every plan. */
#[InOrganisation(null)]
final readonly class ConsultationCalendarController
{
    public function __construct(
        private Security $security,
        private OrganisationRepository $organisationRepository,
        private ConsultationRepository $consultationRepository,
        private EnquiryViewers $enquiryViewers,
        private PlanFeaturesInterface $planFeatures,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/calendar/consultations', name: 'orgs_calendar_consultations', methods: ['GET'])]
    public function list(string $organisationId): JsonResponse
    {
        $organisation = $this->organisationRepository->find($organisationId) ?? throw ApiException::notFound('access.not_found');

        if (!$this->planFeatures->unlocks($organisation->getId(), PlanFeature::Enquiries)) {
            return new JsonResponse(['consultations' => []]);
        }

        $viewer = $this->enquiryViewers->of($organisation, $this->user());

        return new JsonResponse(['consultations' => Vec\map(
            $this->consultationRepository->findSeenBy($organisation, $viewer->membership, $viewer->manages, null),
            static fn (Consultation $consultation): array => [
                'id' => $consultation->getId()->toRfc4122(),
                'enquiryId' => $consultation->getEnquiry()->getId()->toRfc4122(),
                'clientName' => $consultation->getEnquiry()->getClientName(),
                'startsAt' => $consultation->getStartsAt()->setTimezone(new DateTimeZone('UTC'))->format(DateTimeInterface::ATOM),
                'endsAt' => $consultation->getEndsAt()->setTimezone(new DateTimeZone('UTC'))->format(DateTimeInterface::ATOM),
                'timeZone' => $consultation->getTimeZone(),
            ],
        )]);
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
