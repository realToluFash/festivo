<?php

declare(strict_types=1);

namespace App\Domain\Seating\Controller;

use App\Domain\Seating\Http\SeatingSerialiser;
use App\Domain\Seating\RoomFeatureEditor;
use App\Entity\Event;
use App\Entity\SeatingFeature;
use App\Entity\SeatingPlan;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\FeatureShape;
use App\Enum\Permission;
use App\Enum\RoomFeatureKind;
use App\Http\Access\InThisEvent;
use App\Http\Access\Policy\InEvent;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use App\Repository\SeatingPlanRepository;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** The stage, dance floor, bar, exits, pillars and named areas in the room (sc-4010); each carries its own `version`, and is moved with the furniture's arrange step. */
final readonly class SeatingFeaturesController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private SeatingPlanRepository $seatingPlanRepository,
        private RoomFeatureEditor $roomFeatureEditor,
        private SeatingSerialiser $seatingSerialiser,
    ) {
    }

    /** At its kind's size, at the room's centre or the nearest free floor: `atCentre` says which. An area needs a `name`. */
    #[Route('/api/events/{eventId}/seating-plan/features', name: 'seating_features_add', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function add(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $body = Input::body($request, Type\shape([
            'kind' => Type\backed_enum(RoomFeatureKind::class),
            'name' => Type\optional(Type\nullable(Type\string())),
        ]));

        $landing = $this->roomFeatureEditor->addFeature($event, $this->plan($event), $this->user(), $body['kind'], $body['name'] ?? null);

        return $this->seating($event, $landing->feature->getPlan(), Response::HTTP_CREATED, [
            'featureId' => $landing->feature->getId()->toRfc4122(),
            'atCentre' => $landing->atCentre,
        ]);
    }

    /** Any of the fields; needs If-Match with the feature's `version` as an ETag. */
    #[Route('/api/events/{eventId}/seating-plan/features/{featureId}', name: 'seating_features_change', methods: ['PATCH'])]
    #[InEvent(Permission::SeatingManage)]
    public function change(Request $request, string $eventId, #[InThisEvent('featureId')] SeatingFeature $feature): JsonResponse
    {
        $event = $this->event($eventId);
        $body = Input::body($request, Type\shape([
            'name' => Type\optional(Type\nullable(Type\string())),
            'shape' => Type\optional(Type\backed_enum(FeatureShape::class)),
            'widthCm' => Type\optional(Type\int()),
            'lengthCm' => Type\optional(Type\int()),
            'rotation' => Type\optional(Type\int()),
        ]));

        $this->roomFeatureEditor->change($event, $feature, $request->headers->get('If-Match'), $this->user(), $body);

        return $this->seating($event, $feature->getPlan(), Response::HTTP_OK, ['featureId' => $feature->getId()->toRfc4122()]);
    }

    /** Needs If-Match with the feature's `version`. */
    #[Route('/api/events/{eventId}/seating-plan/features/{featureId}', name: 'seating_features_delete', methods: ['DELETE'])]
    #[InEvent(Permission::SeatingManage)]
    public function delete(Request $request, string $eventId, #[InThisEvent('featureId')] SeatingFeature $feature): JsonResponse
    {
        $event = $this->event($eventId);
        $plan = $feature->getPlan();
        $this->roomFeatureEditor->delete($event, $feature, $request->headers->get('If-Match'), $this->user());

        return $this->seating($event, $plan);
    }

    /** @param array<string, string|bool> $extra */
    private function seating(Event $event, SeatingPlan $plan, int $status = Response::HTTP_OK, array $extra = []): JsonResponse
    {
        return new JsonResponse(
            ['seating' => $this->seatingSerialiser->forViewer($event, $plan, $this->user())] + $extra,
            $status,
            ['ETag' => EntityTag::of($plan->getVersion())],
        );
    }

    private function plan(Event $event): SeatingPlan
    {
        return $this->seatingPlanRepository->findOneForEvent($event) ?? throw ApiException::notFound('seating.no_plan');
    }

    private function event(string $id): Event
    {
        return $this->eventRepository->find($id) ?? throw ApiException::notFound('access.not_found');
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
