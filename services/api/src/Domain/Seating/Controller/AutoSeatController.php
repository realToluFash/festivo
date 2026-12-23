<?php

declare(strict_types=1);

namespace App\Domain\Seating\Controller;

use App\Domain\Seating\AutoSeat\AutoSeater;
use App\Domain\Seating\GuestSeater;
use App\Domain\Seating\Http\SeatingSerialiser;
use App\Entity\Event;
use App\Entity\SeatingPlan;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use App\Repository\SeatingPlanRepository;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** Auto-seat by group (sc-4019): Propose, then Accept or Discard a table at a time or all at once. Each answers the plan, whose `proposal` holds what is left of it. */
final readonly class AutoSeatController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private SeatingPlanRepository $seatingPlanRepository,
        private AutoSeater $autoSeater,
        private SeatingSerialiser $seatingSerialiser,
    ) {
    }

    /** Replaces the event's proposal; `proposed` counts its guests, its tables and the guests left over. */
    #[Route('/api/events/{eventId}/seating-plan/auto-seat', name: 'seating_auto_seat_propose', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function propose(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $plan = $this->plan($event);
        $proposed = $this->autoSeater->propose($event, $plan, $this->user());

        return $this->answered($event, $plan, ['proposed' => $proposed]);
    }

    /** `tableIds`, or every table when left out; `moves` undo it as sc-4013's do. A changed table is named in `refused`, and refused 409 `seating_proposal_changed` when it is the only one asked for; 409 `seating_no_proposal` when nothing is proposed there. */
    #[Route('/api/events/{eventId}/seating-plan/auto-seat/accept', name: 'seating_auto_seat_accept', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function accept(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $plan = $this->plan($event);
        $done = $this->autoSeater->accept($event, $plan, $this->user(), $this->tableIds($request));
        $ids = static fn (array $tables): array => Vec\map($tables, static fn (SeatingTable $table): string => $table->getId()->toRfc4122());

        return $this->answered($event, $plan, [
            'moves' => Vec\map($done->moved->moves, static fn (array $move): array => [
                'guestId' => $move['guest']->getId()->toRfc4122(),
                'from' => null === $move['from'] ? null : GuestSeater::refOf($move['from']['place'], $move['from']['seat']),
                'to' => null === $move['to'] ? null : GuestSeater::refOf($move['to']['place'], $move['to']['seat']),
            ]),
            'apart' => false,
            'accepted' => $ids($done->accepted),
            'refused' => $ids($done->refused),
        ]);
    }

    /** `tableIds`, or the whole proposal when left out. */
    #[Route('/api/events/{eventId}/seating-plan/auto-seat/discard', name: 'seating_auto_seat_discard', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function discard(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $plan = $this->plan($event);
        $this->autoSeater->discard($event, $plan, $this->tableIds($request));

        return $this->answered($event, $plan);
    }

    /** @return ?list<string> */
    private function tableIds(Request $request): ?array
    {
        $body = '' === $request->getContent() ? [] : Input::body($request, Type\shape(['tableIds' => Type\optional(Type\nullable(Type\vec(Type\string())))]));

        return $body['tableIds'] ?? null;
    }

    /** @param array<string, mixed> $extra */
    private function answered(Event $event, SeatingPlan $plan, array $extra = []): JsonResponse
    {
        return new JsonResponse(['seating' => $this->seatingSerialiser->forViewer($event, $plan, $this->user()), ...$extra], 200, ['ETag' => EntityTag::of($plan->getVersion())]);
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
