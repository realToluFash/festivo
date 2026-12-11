<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Controller;

use App\Domain\Enquiry\Consultation\ConsultationEditor;
use App\Domain\Enquiry\Consultation\ConsultationTellings;
use App\Domain\Enquiry\EnquiryViewers;
use App\Domain\Enquiry\Http\EnquirySerialiser;
use App\Domain\Enquiry\Model\EnquiryViewer;
use App\Entity\Enquiry;
use App\Entity\User;
use App\Enum\ConsultationHow;
use App\Enum\ConsultationTellWay;
use App\Enum\ConsultationTold;
use App\Enum\ErrorCode;
use App\Enum\PlanFeature;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\ConsultationRepository;
use App\Repository\OrganisationRepository;
use Psl\Iter;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Consultations on an enquiry (sc-31228): booked, changed and cancelled by whoever may edit the enquiry, until each starts. Each answers with the enquiry's whole page. */
#[InOrganisation(null, feature: PlanFeature::Enquiries, featureLocksReading: true)]
final readonly class ConsultationsController
{
    private const string ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

    public function __construct(
        private Security $security,
        private OrganisationRepository $organisationRepository,
        private ConsultationRepository $consultationRepository,
        private EnquiryViewers $enquiryViewers,
        private ConsultationEditor $consultationEditor,
        private ConsultationTellings $consultationTellings,
        private EnquirySerialiser $enquirySerialiser,
    ) {
    }

    /** 201; 422 on each field refused. `ledBy` is an Owner's or an Admin's to choose, the enquiry's assignee when left out; a Member's own is theirs. */
    #[Route('/api/orgs/{organisationId}/enquiries/{enquiryId}/consultations', name: 'orgs_enquiries_consultation_book', requirements: ['enquiryId' => self::ID], methods: ['POST'])]
    public function book(Request $request, string $organisationId, string $enquiryId): JsonResponse
    {
        [$enquiry, $viewer] = $this->enquiry($organisationId, $enquiryId);
        $body = Input::body($request, self::shape());
        $this->consultationEditor->book($enquiry, $viewer, self::typed($body), $body['ledBy'] ?? null, Iter\contains_key($body, 'ledBy'));

        return new JsonResponse($this->enquirySerialiser->enquiryPage($enquiry, $viewer), Response::HTTP_CREATED);
    }

    #[Route('/api/orgs/{organisationId}/enquiries/{enquiryId}/consultations/{consultationId}', name: 'orgs_enquiries_consultation_change', requirements: ['enquiryId' => self::ID], methods: ['PATCH'])]
    public function change(Request $request, string $organisationId, string $enquiryId, string $consultationId): JsonResponse
    {
        [$enquiry, $viewer] = $this->enquiry($organisationId, $enquiryId);
        $consultation = $this->consultationRepository->findOneOn($enquiry, $consultationId) ?? throw ApiException::notFound('consultations.not_found');
        $body = Input::body($request, self::shape());
        $this->consultationEditor->change($enquiry, $consultation, $viewer, self::typed($body), $body['ledBy'] ?? null, Iter\contains_key($body, 'ledBy'));

        return new JsonResponse($this->enquirySerialiser->enquiryPage($enquiry, $viewer));
    }

    /** Kept on the enquiry, marked Cancelled; 409 once it is held or already cancelled. */
    #[Route('/api/orgs/{organisationId}/enquiries/{enquiryId}/consultations/{consultationId}/cancel', name: 'orgs_enquiries_consultation_cancel', requirements: ['enquiryId' => self::ID], methods: ['POST'])]
    public function cancel(string $organisationId, string $enquiryId, string $consultationId): JsonResponse
    {
        [$enquiry, $viewer] = $this->enquiry($organisationId, $enquiryId);
        $consultation = $this->consultationRepository->findOneOn($enquiry, $consultationId) ?? throw ApiException::notFound('consultations.not_found');
        $this->consultationEditor->cancel($enquiry, $consultation, $viewer);

        return new JsonResponse($this->enquirySerialiser->enquiryPage($enquiry, $viewer));
    }

    /** 204 whatever was pressed; nothing in the product reads it back, and it changes nothing the enquiry shows (sc-37133). 409 where Tell {client} is not offered. */
    #[Route('/api/orgs/{organisationId}/enquiries/{enquiryId}/consultations/{consultationId}/tellings', name: 'orgs_enquiries_consultation_tell', requirements: ['enquiryId' => self::ID], methods: ['POST'])]
    public function tell(Request $request, string $organisationId, string $enquiryId, string $consultationId): Response
    {
        [$enquiry] = $this->enquiry($organisationId, $enquiryId);
        $consultation = $this->consultationRepository->findOneOn($enquiry, $consultationId) ?? throw ApiException::notFound('consultations.not_found');
        $body = Input::body($request, Type\shape([
            'way' => Type\backed_enum(ConsultationTellWay::class),
            'told' => Type\backed_enum(ConsultationTold::class),
        ]));
        $this->consultationTellings->record($enquiry, $consultation, $body['way'], $body['told']);

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    /** @return Type\TypeInterface<array{date?: ?string, time?: ?string, timeZone: string, minutes?: int, how?: ConsultationHow, where?: ?string, link?: ?string, ledBy?: ?string}> */
    private static function shape(): Type\TypeInterface
    {
        return Type\shape([
            'date' => Type\optional(Type\nullable(Type\string())),
            'time' => Type\optional(Type\nullable(Type\string())),
            'timeZone' => Type\string(),
            'minutes' => Type\optional(Type\int()),
            'how' => Type\optional(Type\backed_enum(ConsultationHow::class)),
            'where' => Type\optional(Type\nullable(Type\string())),
            'link' => Type\optional(Type\nullable(Type\string())),
            'ledBy' => Type\optional(Type\nullable(Type\string())),
        ]);
    }

    /**
     * @param array{date?: ?string, time?: ?string, timeZone: string, minutes?: int, how?: ConsultationHow, where?: ?string, link?: ?string, ledBy?: ?string} $body
     *
     * @return array{date: ?string, time: ?string, timeZone: string, minutes: int, how: ConsultationHow, where: ?string, link: ?string}
     */
    private static function typed(array $body): array
    {
        return [
            'date' => $body['date'] ?? null,
            'time' => $body['time'] ?? null,
            'timeZone' => $body['timeZone'],
            'minutes' => $body['minutes'] ?? 60,
            'how' => $body['how'] ?? ConsultationHow::InPerson,
            'where' => $body['where'] ?? null,
            'link' => $body['link'] ?? null,
        ];
    }

    /** @return array{0: Enquiry, 1: EnquiryViewer} */
    private function enquiry(string $organisationId, string $enquiryId): array
    {
        $organisation = $this->organisationRepository->find($organisationId) ?? throw ApiException::notFound('access.not_found');
        $viewer = $this->enquiryViewers->of($organisation, $this->user());

        return [$this->enquiryViewers->enquiry($organisation, $viewer, $enquiryId), $viewer];
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
