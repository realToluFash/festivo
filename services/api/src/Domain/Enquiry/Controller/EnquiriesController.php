<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Controller;

use App\AI\Tool\ProposalAcceptance;
use App\Domain\Enquiry\EnquiryEditor;
use App\Domain\Enquiry\EnquiryEventMaker;
use App\Domain\Enquiry\EnquirySearchReader;
use App\Domain\Enquiry\EnquiryViewers;
use App\Domain\Enquiry\Http\EnquirySerialiser;
use App\Domain\Enquiry\Model\EnquiryViewer;
use App\Domain\Enquiry\SameClientFinder;
use App\Domain\Event\Http\EventSerialiser;
use App\Entity\Enquiry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\EnquiryLostReason;
use App\Enum\EnquiryReach;
use App\Enum\EnquirySource;
use App\Enum\EnquiryStatus;
use App\Enum\ErrorCode;
use App\Enum\EventType;
use App\Enum\PlanFeature;
use App\Http\Access\Grants;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\ConsultationRepository;
use App\Repository\EnquiryRepository;
use App\Repository\MembershipRepository;
use App\Repository\OrganisationRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Enquiries (sc-31226), for every active member of an Enterprise organisation: an Owner or an Admin sees and assigns every one, a Member only those assigned to them. Off Enterprise every route answers `plan_required`, reading too. */
#[InOrganisation(null, feature: PlanFeature::Enquiries, featureLocksReading: true)]
final readonly class EnquiriesController
{
    private const string ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

    public function __construct(
        private Security $security,
        private OrganisationRepository $organisationRepository,
        private EnquiryRepository $enquiryRepository,
        private MembershipRepository $membershipRepository,
        private EnquiryViewers $enquiryViewers,
        private EnquiryEditor $enquiryEditor,
        private EnquirySerialiser $enquirySerialiser,
        private SameClientFinder $sameClientFinder,
        private ConsultationRepository $consultationRepository,
        private ClockInterface $clock,
        private EnquirySearchReader $enquirySearchReader,
        private EnquiryEventMaker $enquiryEventMaker,
        private EventSerialiser $eventSerialiser,
        private MembershipDirectoryInterface $membershipDirectory,
    ) {
    }

    /** One tab at a time, with every tab's count; Open lists those with a Next consultation first, soonest first (sc-31228), then the rest by last change; `mine` narrows an Owner's or an Admin's to their own, which is all a Member ever sees. */
    #[Route('/api/orgs/{organisationId}/enquiries', name: 'orgs_enquiries', methods: ['GET'])]
    public function list(Request $request, string $organisationId): JsonResponse
    {
        [$organisation, $viewer] = $this->viewer($organisationId);
        $asked = Input::query($request, Type\shape([
            'status' => Type\optional(Type\backed_enum(EnquiryStatus::class)),
            'mine' => Type\optional(Type\string()),
        ]));
        $status = $asked['status'] ?? EnquiryStatus::Open;
        $mine = !$viewer->manages || '1' === ($asked['mine'] ?? null);
        $narrowedTo = $mine ? $viewer->membership : null;
        $enquiries = $this->enquiryRepository->findListed($organisation, $status, $narrowedTo);
        $next = EnquiryStatus::Open === $status ? $this->consultationRepository->nextOf($enquiries, $this->clock->now()) : [];
        $soonest = static fn (Enquiry $enquiry): int => ($next[$enquiry->getId()->toRfc4122()] ?? null)?->getStartsAt()->getTimestamp() ?? \PHP_INT_MAX;
        $soonestFirst = Vec\sort($enquiries, static fn (Enquiry $one, Enquiry $other): int => $soonest($one) <=> $soonest($other));

        return new JsonResponse([
            'status' => $status->value,
            'mine' => $mine,
            'counts' => $this->enquiryRepository->countByStatus($organisation, $narrowedTo),
            'enquiries' => Vec\map(
                $soonestFirst,
                fn (Enquiry $enquiry): array => $this->enquirySerialiser->listRow($enquiry, $viewer, $next[$enquiry->getId()->toRfc4122()] ?? null),
            ),
            'may' => ['assign' => $viewer->manages],
        ]);
    }

    /** Search (sc-42749): in the body, never the address, as a client's name, phone or email is personal data (OWASP ASVS V8.3.1), and never recorded. Every match in Open, Won and Lost, each with its count, scoped as the list is; under two characters, nothing. */
    #[Route('/api/orgs/{organisationId}/enquiries/search', name: 'orgs_enquiries_search', methods: ['POST'])]
    public function search(Request $request, string $organisationId): JsonResponse
    {
        [$organisation, $viewer] = $this->viewer($organisationId);
        $body = Input::body($request, Type\shape([
            'search' => Type\string(),
            'mine' => Type\optional(Type\bool()),
        ]));
        $mine = !$viewer->manages || ($body['mine'] ?? false);
        $search = $this->enquirySearchReader->read($organisation, $body['search']);
        $found = null === $search ? [] : $this->enquiryRepository->findSearched($organisation, $search, $mine ? $viewer->membership : null);
        $groups = [];

        foreach (EnquiryStatus::cases() as $status) {
            $groups[$status->value] = Vec\map(
                Vec\filter($found, static fn (Enquiry $enquiry): bool => $enquiry->getStatus() === $status),
                fn (Enquiry $enquiry): array => $this->enquirySerialiser->listRow($enquiry, $viewer),
            );
        }

        return new JsonResponse([
            'mine' => $mine,
            'total' => Iter\count($found),
            'counts' => Dict\map($groups, static fn (array $rows): int => Iter\count($rows)),
            'results' => $groups,
            'may' => ['assign' => $viewer->manages],
        ]);
    }

    /** The active members an Owner or an Admin may assign an enquiry to, the viewer first. */
    #[Route('/api/orgs/{organisationId}/enquiries/assignees', name: 'orgs_enquiries_assignees', methods: ['GET'])]
    public function assignees(string $organisationId): JsonResponse
    {
        [$organisation, $viewer] = $this->viewer($organisationId);

        if (!$viewer->manages) {
            throw ApiException::forbidden('enquiries.assign_refused');
        }

        $members = $this->membershipRepository->findActiveIn($organisation);
        $own = Vec\filter($members, static fn (Membership $one): bool => $one->getId()->equals($viewer->membership->getId()));
        $others = Vec\filter($members, static fn (Membership $one): bool => !$one->getId()->equals($viewer->membership->getId()));

        return new JsonResponse(['assignees' => Vec\map([...$own, ...$others], fn (Membership $one): ?array => $this->enquirySerialiser->assigneeOf($one, $viewer))]);
    }

    /** Who Create event may make the event's Lead (sc-31232): the organisation's active Members, never an Owner or an Admin. */
    #[Route('/api/orgs/{organisationId}/enquiries/leads', name: 'orgs_enquiries_leads', methods: ['GET'])]
    public function leads(string $organisationId): JsonResponse
    {
        [$organisation, $viewer] = $this->viewer($organisationId);

        if (!$viewer->manages) {
            throw ApiException::forbidden('enquiries.create_event_refused');
        }

        return new JsonResponse(['leads' => Vec\map($this->enquiryEventMaker->leadsIn($organisation), fn (Membership $one): ?array => $this->enquirySerialiser->assigneeOf($one, $viewer))]);
    }

    /** 201 with the enquiry; 422 on each field refused, everything typed left to the client to keep. */
    #[Route('/api/orgs/{organisationId}/enquiries', name: 'orgs_enquiries_create', methods: ['POST'])]
    public function create(Request $request, string $organisationId): JsonResponse
    {
        [$organisation, $viewer] = $this->viewer($organisationId);
        $body = Input::body($request, Type\shape([
            'phoneNumber' => Type\optional(Type\nullable(Type\string())),
            'phoneCountryCode' => Type\optional(Type\nullable(Type\string())),
            'email' => Type\optional(Type\nullable(Type\string())),
            'bestWay' => Type\optional(Type\nullable(Type\backed_enum(EnquiryReach::class))),
            'eventType' => Type\optional(Type\nullable(Type\backed_enum(EventType::class))),
            'date' => Type\optional(Type\nullable(Type\string())),
            'guests' => Type\optional(Type\nullable(Type\int())),
            'where' => Type\optional(Type\nullable(Type\string())),
            'budgetAmount' => Type\optional(Type\nullable(Type\string())),
            'budgetCurrency' => Type\optional(Type\nullable(Type\string())),
            'foundVia' => Type\optional(Type\nullable(Type\backed_enum(EnquirySource::class))),
            'clientName' => Type\string(),
            'note' => Type\optional(Type\nullable(Type\string())),
            'assignedTo' => Type\optional(Type\nullable(Type\string())),
        ]));
        $typed = [
            'clientName' => $body['clientName'],
            'phoneNumber' => $body['phoneNumber'] ?? null,
            'phoneCountryCode' => $body['phoneCountryCode'] ?? null,
            'email' => $body['email'] ?? null,
            'bestWay' => $body['bestWay'] ?? null,
            'eventType' => $body['eventType'] ?? null,
            'date' => $body['date'] ?? null,
            'guests' => $body['guests'] ?? null,
            'where' => $body['where'] ?? null,
            'budgetAmount' => $body['budgetAmount'] ?? null,
            'budgetCurrency' => $body['budgetCurrency'] ?? null,
            'foundVia' => $body['foundVia'] ?? null,
        ];
        $enquiry = $this->enquiryEditor->create($organisation, $viewer, $typed, $body['note'] ?? null, $body['assignedTo'] ?? null);

        return new JsonResponse($this->enquirySerialiser->enquiryPage($enquiry, $viewer), Response::HTTP_CREATED);
    }

    /** Asked before Save: an Open enquiry with this phone or email, named only to someone who may see it. */
    #[Route('/api/orgs/{organisationId}/enquiries/same-client', name: 'orgs_enquiries_same_client', methods: ['POST'])]
    public function sameClient(Request $request, string $organisationId): JsonResponse
    {
        [$organisation, $viewer] = $this->viewer($organisationId);
        $body = Input::body($request, Type\shape([
            'phoneNumber' => Type\optional(Type\nullable(Type\string())),
            'phoneCountryCode' => Type\optional(Type\nullable(Type\string())),
            'email' => Type\optional(Type\nullable(Type\string())),
            'except' => Type\optional(Type\nullable(Type\string())),
        ]));

        return new JsonResponse(['match' => $this->sameClientFinder->find(
            $organisation,
            $viewer,
            $body['phoneNumber'] ?? null,
            $body['phoneCountryCode'] ?? null,
            $body['email'] ?? null,
            $body['except'] ?? null,
        )]);
    }

    #[Route('/api/orgs/{organisationId}/enquiries/{enquiryId}', name: 'orgs_enquiries_show', requirements: ['enquiryId' => self::ID], methods: ['GET'])]
    public function show(string $organisationId, string $enquiryId): JsonResponse
    {
        [$organisation, $viewer] = $this->viewer($organisationId);

        return new JsonResponse($this->enquirySerialiser->enquiryPage($this->enquiryViewers->enquiry($organisation, $viewer, $enquiryId), $viewer));
    }

    /** Only the fields sent change; `assignedTo` is an Owner's or an Admin's to send, 403 to a Member. */
    #[Route('/api/orgs/{organisationId}/enquiries/{enquiryId}', name: 'orgs_enquiries_edit', requirements: ['enquiryId' => self::ID], methods: ['PATCH'])]
    public function edit(Request $request, string $organisationId, string $enquiryId): JsonResponse
    {
        [$organisation, $viewer] = $this->viewer($organisationId);
        $enquiry = $this->enquiryViewers->enquiry($organisation, $viewer, $enquiryId);
        $body = Input::body($request, Type\shape([
            'phoneNumber' => Type\optional(Type\nullable(Type\string())),
            'phoneCountryCode' => Type\optional(Type\nullable(Type\string())),
            'email' => Type\optional(Type\nullable(Type\string())),
            'bestWay' => Type\optional(Type\nullable(Type\backed_enum(EnquiryReach::class))),
            'eventType' => Type\optional(Type\nullable(Type\backed_enum(EventType::class))),
            'date' => Type\optional(Type\nullable(Type\string())),
            'guests' => Type\optional(Type\nullable(Type\int())),
            'where' => Type\optional(Type\nullable(Type\string())),
            'budgetAmount' => Type\optional(Type\nullable(Type\string())),
            'budgetCurrency' => Type\optional(Type\nullable(Type\string())),
            'foundVia' => Type\optional(Type\nullable(Type\backed_enum(EnquirySource::class))),
            'clientName' => Type\optional(Type\string()),
            'assignedTo' => Type\optional(Type\nullable(Type\string())),
        ]));

        if (Iter\contains_key($body, 'assignedTo')) {
            $this->enquiryEditor->assign($enquiry, $viewer, $body['assignedTo'] ?? null);
        }

        $sent = Dict\filter_keys($body, static fn (string $key): bool => 'assignedTo' !== $key);

        if ([] !== $sent) {
            $this->enquiryEditor->edit($enquiry, $viewer, $sent);
        }

        return new JsonResponse($this->enquirySerialiser->enquiryPage($enquiry, $viewer));
    }

    #[Route('/api/orgs/{organisationId}/enquiries/{enquiryId}/notes', name: 'orgs_enquiries_note_add', requirements: ['enquiryId' => self::ID], methods: ['POST'])]
    public function addNote(Request $request, string $organisationId, string $enquiryId): JsonResponse
    {
        [$organisation, $viewer] = $this->viewer($organisationId);
        $enquiry = $this->enquiryViewers->enquiry($organisation, $viewer, $enquiryId);
        $body = Input::body($request, Type\shape(['text' => Type\nullable(Type\string())]));
        $this->enquiryEditor->addNote($enquiry, $viewer, $body['text']);

        return new JsonResponse($this->enquirySerialiser->enquiryPage($enquiry, $viewer), Response::HTTP_CREATED);
    }

    /** Its author's alone: 403 to anybody else. */
    #[Route('/api/orgs/{organisationId}/enquiries/{enquiryId}/notes/{noteId}', name: 'orgs_enquiries_note_edit', requirements: ['enquiryId' => self::ID], methods: ['PATCH'])]
    public function editNote(Request $request, string $organisationId, string $enquiryId, string $noteId): JsonResponse
    {
        [$organisation, $viewer] = $this->viewer($organisationId);
        $enquiry = $this->enquiryViewers->enquiry($organisation, $viewer, $enquiryId);
        $body = Input::body($request, Type\shape(['text' => Type\nullable(Type\string())]));
        $this->enquiryEditor->editNote($enquiry, $viewer, $noteId, $body['text']);

        return new JsonResponse($this->enquirySerialiser->enquiryPage($enquiry, $viewer));
    }

    /** Close as lost: a reason, and a line of up to 200 characters, refused on `line` with the enquiry left Open. */
    #[Route('/api/orgs/{organisationId}/enquiries/{enquiryId}/close', name: 'orgs_enquiries_close', requirements: ['enquiryId' => self::ID], methods: ['POST'])]
    public function close(Request $request, string $organisationId, string $enquiryId): JsonResponse
    {
        [$organisation, $viewer] = $this->viewer($organisationId);
        $enquiry = $this->enquiryViewers->enquiry($organisation, $viewer, $enquiryId);
        $body = Input::body($request, Type\shape([
            'reason' => Type\backed_enum(EnquiryLostReason::class),
            'line' => Type\optional(Type\nullable(Type\string())),
        ]));
        $this->enquiryEditor->closeAsLost($enquiry, $viewer, $body['reason'], $body['line'] ?? null);

        return new JsonResponse($this->enquirySerialiser->enquiryPage($enquiry, $viewer));
    }

    /** Create event (sc-31232): New event's body and its refusals, with `lead` a Member to give the role Lead. 201 with the Draft and the enquiry now Won; an `Assistant-Call-Id` only from a `propose_event` call for this enquiry (sc-170796); 403 to a Member, and `enquiry_not_open` (409) with nothing created once it is Won or Lost. */
    #[Route('/api/orgs/{organisationId}/enquiries/{enquiryId}/event', name: 'orgs_enquiries_event', requirements: ['enquiryId' => self::ID], defaults: [ProposalAcceptance::FOR => ['propose_event', 'enquiryId']], methods: ['POST'])]
    public function createEvent(Request $request, string $organisationId, string $enquiryId): JsonResponse
    {
        [$organisation, $viewer] = $this->viewer($organisationId);
        $enquiry = $this->enquiryViewers->enquiry($organisation, $viewer, $enquiryId);
        $body = Input::body($request, Type\shape([
            'name' => Type\optional(Type\nullable(Type\string())),
            'type' => Type\optional(Type\nullable(Type\string())),
            'startsAt' => Type\optional(Type\nullable(Type\string())),
            'endsAt' => Type\optional(Type\nullable(Type\string())),
            'timeZone' => Type\optional(Type\nullable(Type\string())),
            'currency' => Type\optional(Type\nullable(Type\string())),
            'venue' => Type\optional(Type\nullable(Type\shape([
                'name' => Type\optional(Type\nullable(Type\string())),
                'address' => Type\optional(Type\nullable(Type\string())),
                'addressId' => Type\optional(Type\nullable(Type\string())),
            ]))),
            'arrivalNote' => Type\optional(Type\nullable(Type\string())),
            'hosts' => Type\optional(Type\vec(Type\string())),
            'lead' => Type\optional(Type\nullable(Type\string())),
        ]));
        $event = $this->enquiryEventMaker->make($enquiry, $viewer, [
            'name' => $body['name'] ?? null,
            'type' => $body['type'] ?? null,
            'startsAt' => $body['startsAt'] ?? null,
            'endsAt' => $body['endsAt'] ?? null,
            'timeZone' => $body['timeZone'] ?? null,
            'currency' => $body['currency'] ?? null,
            'venue' => $body['venue'] ?? null,
            'arrivalNote' => $body['arrivalNote'] ?? null,
            'hosts' => $body['hosts'] ?? [],
        ], $body['lead'] ?? null);
        $grants = $this->membershipDirectory->grantsOnEvent($viewer->user, $organisation->getId(), $event->getId()) ?? Grants::only([]);

        return new JsonResponse([
            'event' => $this->eventSerialiser->event($event, $grants),
            'enquiry' => $this->enquirySerialiser->enquiryPage($enquiry, $viewer),
        ], Response::HTTP_CREATED);
    }

    #[Route('/api/orgs/{organisationId}/enquiries/{enquiryId}/reopen', name: 'orgs_enquiries_reopen', requirements: ['enquiryId' => self::ID], methods: ['POST'])]
    public function reopen(string $organisationId, string $enquiryId): JsonResponse
    {
        [$organisation, $viewer] = $this->viewer($organisationId);
        $enquiry = $this->enquiryViewers->enquiry($organisation, $viewer, $enquiryId);
        $this->enquiryEditor->reopen($enquiry, $viewer);

        return new JsonResponse($this->enquirySerialiser->enquiryPage($enquiry, $viewer));
    }

    /** For good, with its notes: an Owner's or an Admin's, 403 to a Member, and `enquiry_has_event` (409) once it is Won (sc-31235). */
    #[Route('/api/orgs/{organisationId}/enquiries/{enquiryId}', name: 'orgs_enquiries_delete', requirements: ['enquiryId' => self::ID], methods: ['DELETE'])]
    public function delete(string $organisationId, string $enquiryId): Response
    {
        [$organisation, $viewer] = $this->viewer($organisationId);
        $this->enquiryEditor->delete($this->enquiryViewers->enquiry($organisation, $viewer, $enquiryId), $viewer);

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    /** @return array{0: Organisation, 1: EnquiryViewer} */
    private function viewer(string $organisationId): array
    {
        $organisation = $this->organisationRepository->find($organisationId) ?? throw ApiException::notFound('access.not_found');

        return [$organisation, $this->enquiryViewers->of($organisation, $this->user())];
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
