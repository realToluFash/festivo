<?php

declare(strict_types=1);

namespace App\Domain\Seating\Controller;

use App\AI\Tool\ProposalAcceptance;
use App\Domain\Seating\Assistant\FloorPlan\FloorPlanFiles;
use App\Domain\Seating\Assistant\FloorPlan\ProposedItem;
use App\Domain\Seating\Assistant\FloorPlan\ProposedRoomAccepter;
use App\Domain\Seating\Http\SeatingForViewer;
use App\Entity\Event;
use App\Entity\SeatingFeature;
use App\Entity\SeatingPlan;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Http\Exception\ShapeRefusal;
use App\Http\Input;
use App\Repository\EventRepository;
use App\Repository\SeatingPlanRepository;
use DateTimeImmutable;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** A venue's floor plan on its way to the assistant, and the room it proposed on its way into the plan (sc-3996). */
final readonly class FloorPlanController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private SeatingPlanRepository $seatingPlanRepository,
        private FloorPlanFiles $floorPlanFiles,
        private ProposedRoomAccepter $proposedRoomAccepter,
        private SeatingForViewer $seatingForViewer,
    ) {
    }

    /** `id` is what the chat names the file by; refused 403 `drafting_off` before anything is uploaded while no draft can be paid for. */
    #[Route('/api/events/{eventId}/seating-plan/floor-plan-uploads', name: 'seating_floor_plan_uploads_create', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function signUpload(Request $request, string $eventId): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'contentType' => Type\string(),
            'size' => Type\int(),
            'filename' => Type\string(),
        ]));
        [$event] = $this->room($eventId);
        $signed = $this->floorPlanFiles->signUpload($event, $this->user(), $body['contentType'], $body['size'], $body['filename'], $request->getLocale());

        return new JsonResponse(['id' => $signed['id']->toRfc4122(), 'upload' => $signed['upload']->toArray()], Response::HTTP_CREATED);
    }

    /** `items` as the proposal gave them; `added` names each with the id and version Undo sends back, and `refused` each that no longer fits, with its reason in words. */
    #[Route('/api/events/{eventId}/seating-plan/assistant/room/accept', name: 'seating_assistant_room_accept', defaults: [ProposalAcceptance::FOR => ['propose_room', null]], methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function accept(Request $request, string $eventId): JsonResponse
    {
        if (!$request->headers->has(ProposalAcceptance::HEADER)) {
            throw new ShapeRefusal(ProposalAcceptance::HEADER);
        }

        $body = Input::body($request, Type\shape([
            'items' => Type\non_empty_vec(Type\shape([
                'key' => Type\non_empty_string(),
                'item' => Type\union(Type\literal_scalar('table'), Type\literal_scalar('feature')),
                'kind' => Type\string(),
                'shape' => Type\string(),
                'name' => Type\string(),
                'seats' => Type\int(),
                'widthCm' => Type\int(),
                'lengthCm' => Type\int(),
                'rotation' => Type\int(),
                'xCm' => Type\int(),
                'yCm' => Type\int(),
            ])),
        ]));
        [$event, $plan] = $this->room($eventId);
        $proposedAt = Type\instance_of(DateTimeImmutable::class)->coerce($request->attributes->get(ProposalAcceptance::PROPOSED_AT));
        $done = $this->proposedRoomAccepter->accept($event, $plan, $this->user(), Vec\map($body['items'], static fn (array $one): ProposedItem => new ProposedItem($one['key'], 'table' === $one['item'], $one['kind'], $one['shape'], $one['name'], $one['seats'], $one['widthCm'], $one['lengthCm'], $one['rotation'], $one['xCm'], $one['yCm'])), $proposedAt);

        return $this->answered($event, $plan, [
            'added' => Vec\map_with_key($done->added, static fn (string $key, SeatingTable|SeatingFeature $item): array => [
                'key' => $key,
                'kind' => $item instanceof SeatingTable ? 'table' : 'feature',
                'id' => $item->getId()->toRfc4122(),
                'version' => $item->getVersion(),
            ]),
            'refused' => Vec\map_with_key($done->refused, static fn (string $key, string $reason): array => ['key' => $key, 'reason' => $reason]),
        ]);
    }

    /** `items` as Accept's `added` named them; 409 `seating_undo_stale` and nothing removed once any of them changed or has someone at it. */
    #[Route('/api/events/{eventId}/seating-plan/assistant/room/undo', name: 'seating_assistant_room_undo', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function undo(Request $request, string $eventId): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'items' => Type\non_empty_vec(Type\shape([
                'kind' => Type\union(Type\literal_scalar('table'), Type\literal_scalar('feature')),
                'id' => Type\string(),
                'version' => Type\int(),
            ])),
        ]));
        [$event, $plan] = $this->room($eventId);
        $this->proposedRoomAccepter->undo($event, $plan, $this->user(), $body['items']);

        return $this->answered($event, $plan, []);
    }

    /** @return array{Event, SeatingPlan} */
    private function room(string $eventId): array
    {
        $event = $this->eventRepository->find($eventId) ?? throw ApiException::notFound('access.not_found');

        return [$event, $this->seatingPlanRepository->findOneForEvent($event) ?? throw ApiException::notFound('seating.no_plan')];
    }

    /** @param array<string, mixed> $extra */
    private function answered(Event $event, SeatingPlan $plan, array $extra): JsonResponse
    {
        return new JsonResponse(['seating' => $this->seatingForViewer->seating($event, $plan, $this->user()), ...$extra], Response::HTTP_OK, ['ETag' => EntityTag::of($plan->getVersion())]);
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
