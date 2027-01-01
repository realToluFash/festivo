<?php

declare(strict_types=1);

namespace App\Domain\Service\Controller;

use App\Domain\Service\Team\TeamBoard;
use App\Domain\Service\Team\TeamMoves;
use App\Domain\Staff\Erasure\StaffingWrite;
use App\Domain\Staff\Station\StationPlan;
use App\Entity\Event;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use App\Repository\StaffMemberRepository;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** Team (sc-36034): service.manage's tab, moving people between sections and kitchen stations mid-service. Not a queued tap: a move replayed later says a station is covered while nobody on it was told. */
final readonly class TeamController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private StaffMemberRepository $staffMemberRepository,
        private TeamBoard $teamBoard,
        private TeamMoves $teamMoves,
        private StationPlan $stationPlan,
    ) {
    }

    #[Route('/api/events/{eventId}/service/team', name: 'service_team', methods: ['GET'])]
    #[InEvent(Permission::ServiceManage)]
    public function read(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->stationPlan->endAsWell($event);

        return new JsonResponse($this->teamBoard->of($event, $this->user()));
    }

    /** `seen` is the person's stations as Team showed them; `instead` is false for As well, and left out for someone on no station. Answers Team as it is now. */
    #[Route('/api/events/{eventId}/service/team/moves', name: 'service_team_move', methods: ['POST'])]
    #[StaffingWrite]
    #[InEvent(Permission::ServiceManage)]
    public function move(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $body = Input::body($request, Type\shape([
            'person' => Type\string(),
            'station' => Type\string(),
            'instead' => Type\optional(Type\nullable(Type\bool())),
            'seen' => Type\vec(Type\string()),
        ]));
        $this->stationPlan->endAsWell($event);
        $this->teamMoves->move($this->person($event, $body['person']), $body['station'], $body['instead'] ?? null, $body['seen'], $this->user());

        return new JsonResponse($this->teamBoard->of($event, $this->user()));
    }

    private function person(Event $event, string $id): StaffMember
    {
        $person = Uuid::isValid($id) ? $this->staffMemberRepository->findOneInEvent($event->getId(), Uuid::fromString($id)) : null;

        return $person ?? throw ApiException::notFound('access.not_found');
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
