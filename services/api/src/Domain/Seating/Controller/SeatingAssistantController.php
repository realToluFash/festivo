<?php

declare(strict_types=1);

namespace App\Domain\Seating\Controller;

use App\AI\Tool\ProposalAcceptance;
use App\Domain\Seating\Assistant\ProposedSeatsAccepter;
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
use App\Http\Exception\ShapeRefusal;
use App\Http\Input;
use App\Repository\EventRepository;
use App\Repository\SeatingPlanRepository;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** Accepting the assistant's seat proposal (sc-3993), which lives in the person's conversation and not on the plan: the request carries each table's stamp from the proposal and names its propose call in `Assistant-Call-Id`, so the audit entry is the person's, proposed by the assistant (sc-3985). */
final readonly class SeatingAssistantController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private SeatingPlanRepository $seatingPlanRepository,
        private ProposedSeatsAccepter $proposedSeatsAccepter,
        private SeatingSerialiser $seatingSerialiser,
    ) {
    }

    /** `tables`, each with its `stamp` and the `seats` proposed at it; answers as Auto-seat's Accept: `moves` undo it as sc-4013's do, a changed table is named in `refused`, and refused 409 `seating_proposal_changed` when it is the only one asked for. */
    #[Route('/api/events/{eventId}/seating-plan/assistant/accept', name: 'seating_assistant_accept', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function accept(Request $request, string $eventId): JsonResponse
    {
        if (!$request->headers->has(ProposalAcceptance::HEADER)) {
            throw new ShapeRefusal(ProposalAcceptance::HEADER);
        }

        $body = Input::body($request, Type\shape([
            'tables' => Type\non_empty_vec(Type\shape([
                'tableId' => Type\string(),
                'stamp' => Type\string(),
                'seats' => Type\vec(Type\shape(['guestId' => Type\string(), 'seat' => Type\positive_int()])),
            ])),
        ]));
        $event = $this->eventRepository->find($eventId) ?? throw ApiException::notFound('access.not_found');
        $plan = $this->seatingPlanRepository->findOneForEvent($event) ?? throw ApiException::notFound('seating.no_plan');
        $done = $this->proposedSeatsAccepter->accept($event, $plan, $this->user(), $body['tables']);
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

    /** @param array<string, mixed> $extra */
    private function answered(Event $event, SeatingPlan $plan, array $extra): JsonResponse
    {
        return new JsonResponse(['seating' => $this->seatingSerialiser->forViewer($event, $plan, $this->user()), ...$extra], 200, ['ETag' => EntityTag::of($plan->getVersion())]);
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
