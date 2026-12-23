<?php

declare(strict_types=1);

namespace App\Domain\Seating\Controller;

use App\Domain\Seating\Http\SeatingSerialiser;
use App\Domain\Seating\Model\Room;
use App\Domain\Seating\SeatingLayouts;
use App\Domain\Seating\SeatingPlanEditor;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\SeatingLayout;
use App\Entity\SeatingPlan;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Policy\InEvent;
use App\Http\Access\Policy\InOrganisation;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use App\Repository\OrganisationRepository;
use App\Repository\SeatingLayoutRepository;
use App\Repository\SeatingPlanRepository;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** An organisation's saved rooms (sc-4718): seating.manage, across the organisation or on any one event, lists, renames and deletes them; on an event, it saves the plan's room as one and starts an empty plan from one. From outside the organisation the library is not theirs: 403 on all five, even on an event they edit (Decided, 12 Dec). */
final readonly class SeatingLayoutsController
{
    public function __construct(
        private Security $security,
        private OrganisationRepository $organisationRepository,
        private EventRepository $eventRepository,
        private SeatingPlanRepository $seatingPlanRepository,
        private SeatingLayoutRepository $seatingLayoutRepository,
        private SeatingLayouts $seatingLayouts,
        private SeatingPlanEditor $seatingPlanEditor,
        private SeatingSerialiser $seatingSerialiser,
        private MembershipDirectoryInterface $membershipDirectory,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/seating-layouts', name: 'seating_layouts_list', methods: ['GET'])]
    #[InOrganisation(Permission::SeatingManage, orOnAnEvent: true)]
    public function list(string $organisationId): JsonResponse
    {
        return new JsonResponse([
            'layouts' => Vec\map($this->seatingLayoutRepository->findInOrganisation($this->organisation($organisationId)), self::serialised(...)),
            'limit' => SeatingLayout::PER_ORGANISATION,
        ]);
    }

    /** The event's plan's room. Refused `validation_failed` on `name`, and 409 `seating_layout_limit` past 50. */
    #[Route('/api/events/{eventId}/seating-layouts', name: 'seating_layouts_save', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function save(Request $request, string $eventId): JsonResponse
    {
        $event = $this->memberEvent($eventId);
        $body = Input::body($request, Type\shape(['name' => Type\string()]));
        $plan = $this->seatingPlanRepository->findOneForEvent($event) ?? throw ApiException::notFound('seating.no_plan');

        return new JsonResponse(['layout' => self::serialised($this->seatingLayouts->save($event, $plan, $body['name'], $this->user()))], Response::HTTP_CREATED);
    }

    /** Answered as starting the plan is. Refused 409 `seating_plan_exists` once the event has a plan. */
    #[Route('/api/events/{eventId}/seating-plan/from-layout', name: 'seating_plan_from_layout', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function use(Request $request, string $eventId): JsonResponse
    {
        $event = $this->memberEvent($eventId);
        $body = Input::body($request, Type\shape(['layoutId' => Type\string()]));
        $layout = $this->layout($event->getOrganisation(), $body['layoutId']);
        $plan = $this->seatingPlanEditor->startFrom($event, $this->user(), Room::fromArray($layout->getRoom()));

        return $this->seating($event, $plan);
    }

    #[Route('/api/orgs/{organisationId}/seating-layouts/{layoutId}', name: 'seating_layouts_rename', methods: ['PATCH'])]
    #[InOrganisation(Permission::SeatingManage, orOnAnEvent: true)]
    public function rename(Request $request, string $organisationId, string $layoutId): JsonResponse
    {
        $layout = $this->layout($this->organisation($organisationId), $layoutId);
        $body = Input::body($request, Type\shape(['name' => Type\string()]));
        $this->seatingLayouts->rename($layout, $body['name']);

        return new JsonResponse(['layout' => self::serialised($layout)]);
    }

    /** A plan made from it keeps its room. */
    #[Route('/api/orgs/{organisationId}/seating-layouts/{layoutId}', name: 'seating_layouts_delete', methods: ['DELETE'])]
    #[InOrganisation(Permission::SeatingManage, orOnAnEvent: true)]
    public function delete(string $organisationId, string $layoutId): Response
    {
        $this->seatingLayouts->delete($this->layout($this->organisation($organisationId), $layoutId));

        return new Response(status: Response::HTTP_NO_CONTENT);
    }

    /** @return array{id: string, name: string, tables: int, seats: int, room: array<string, mixed>} */
    private static function serialised(SeatingLayout $layout): array
    {
        return [
            'id' => $layout->getId()->toRfc4122(),
            'name' => $layout->getName(),
            'tables' => $layout->getTables(),
            'seats' => $layout->getSeats(),
            'room' => Room::fromArray($layout->getRoom())->toArray(),
        ];
    }

    private function seating(Event $event, SeatingPlan $plan): JsonResponse
    {
        return new JsonResponse(['seating' => $this->seatingSerialiser->forViewer($event, $plan, $this->user())], Response::HTTP_CREATED, ['ETag' => EntityTag::of($plan->getVersion())]);
    }

    private function layout(Organisation $organisation, string $id): SeatingLayout
    {
        $layout = Uuid::isValid($id) ? $this->seatingLayoutRepository->findOneInOrganisation($organisation, Uuid::fromString($id)) : null;

        return $layout ?? throw ApiException::notFound('access.not_found');
    }

    private function organisation(string $id): Organisation
    {
        return $this->organisationRepository->find($id) ?? throw ApiException::notFound('access.not_found');
    }

    private function memberEvent(string $id): Event
    {
        $event = $this->eventRepository->find($id) ?? throw ApiException::notFound('access.not_found');

        if (null === $this->membershipDirectory->grantsIn($this->user(), $event->getOrganisation()->getId())) {
            throw ApiException::permissionRequired(Permission::SeatingManage);
        }

        return $event;
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
