<?php

declare(strict_types=1);

namespace App\Domain\Seating\Controller;

use App\Domain\Guest\Controller\GuestsTogetherController;
use App\Domain\Seating\GuestSeater;
use App\Domain\Seating\Http\SeatingForViewer;
use App\Domain\Seating\Moved;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\SeatingPlan;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use App\Repository\GuestRepository;
use App\Repository\SeatingPlanRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** Who sits where (sc-4013): each action answers the plan, its `moves` (a guest's `from` and `to` chair, null for Without a seat) and `apart`; its moves sent to `undo` put it back. */
final readonly class SeatingGuestsController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private GuestRepository $guestRepository,
        private SeatingPlanRepository $seatingPlanRepository,
        private GuestSeater $guestSeater,
        private SeatingForViewer $seatingForViewer,
    ) {
    }

    /** With their party unless `justGuest`; refused 409 `seating_table_full`, `seating_table_short` (with `free` and `party`), `seating_seat_taken` or `seating_guest_not_waiting`. */
    #[Route('/api/events/{eventId}/seating-plan/guests/seat', name: 'seating_guests_seat', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function seat(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $plan = $this->plan($event);
        $body = Input::body($request, Type\shape([
            'guestId' => Type\string(),
            'kind' => self::kind(),
            'placeId' => Type\string(),
            'seat' => Type\optional(Type\nullable(Type\int())),
            'justGuest' => Type\optional(Type\bool()),
        ]));

        $done = $this->guestSeater->seat($event, $plan, $this->user(), $this->guest($event, $body['guestId']), $this->guestSeater->placeIn($plan, $body['kind'], $body['placeId']), $body['seat'] ?? null, $body['justGuest'] ?? false);

        return $this->answered($event, $plan, $done);
    }

    #[Route('/api/events/{eventId}/seating-plan/guests/swap', name: 'seating_guests_swap', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function swap(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $plan = $this->plan($event);
        $body = Input::body($request, Type\shape([
            'guestId' => Type\string(),
            'withGuestId' => Type\string(),
        ]));

        $done = $this->guestSeater->swap($event, $plan, $this->user(), $this->guest($event, $body['guestId']), $this->guest($event, $body['withGuestId']));

        return $this->answered($event, $plan, $done);
    }

    #[Route('/api/events/{eventId}/seating-plan/guests/unseat', name: 'seating_guests_unseat', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function unseat(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $plan = $this->plan($event);
        $body = Input::body($request, Type\shape([
            'guestIds' => Type\optional(Type\vec(Type\string())),
            'kind' => Type\optional(self::kind()),
            'placeId' => Type\optional(Type\string()),
        ]));
        $place = isset($body['kind'], $body['placeId']) ? $this->guestSeater->placeIn($plan, $body['kind'], $body['placeId']) : null;
        $guests = Vec\map($body['guestIds'] ?? [], fn (string $id): Guest => $this->guest($event, $id));

        $done = $this->guestSeater->unseat($event, $plan, $this->user(), $guests, $place);

        return $this->answered($event, $plan, $done);
    }

    #[Route('/api/events/{eventId}/seating-plan/guests/move-everyone', name: 'seating_guests_move_everyone', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function moveEveryone(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $plan = $this->plan($event);
        $place = Type\shape(['kind' => self::kind(), 'id' => Type\string()]);
        $body = Input::body($request, Type\shape(['from' => $place, 'to' => $place]));

        $done = $this->guestSeater->moveEveryone(
            $event,
            $plan,
            $this->user(),
            $this->guestSeater->placeIn($plan, $body['from']['kind'], $body['from']['id']),
            $this->guestSeater->placeIn($plan, $body['to']['kind'], $body['to']['id']),
        );

        return $this->answered($event, $plan, $done);
    }

    /** Each of `guestIds` with their party, whole and in that order (sc-4025): `noRoom` and `notComing` name those left out, and `filledUp` says the table had `freeWhenChosen` free when picked. Refused 409 `seating_table_gone`. */
    #[Route('/api/events/{eventId}/seating-plan/guests/assign-table', name: 'seating_guests_assign_table', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function assignTable(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $plan = $this->plan($event);
        $body = Input::body($request, Type\shape([
            'guestIds' => Type\vec(Type\string()),
            'tableId' => Type\string(),
            'freeWhenChosen' => Type\optional(Type\nullable(Type\int())),
        ]));
        if (Iter\count($body['guestIds']) > GuestsTogetherController::MOST_AT_ONCE) {
            throw ApiException::validation([[
                'propertyPath' => 'guestIds',
                'message' => 'validation.guests_too_many',
                'code' => ErrorCode::ValidationFailed->value,
                'parameters' => ['{most}' => GuestsTogetherController::MOST_AT_ONCE],
            ]]);
        }

        $selected = Vec\map(Vec\unique($body['guestIds']), function (string $id) use ($event): Guest {
            $guest = $this->guest($event, $id);

            return null === $guest->getHost() || null !== GuestSeater::householdOf($guest) ? $guest : throw ApiException::notFound('access.not_found');
        });

        $done = $this->guestSeater->assignTable($event, $plan, $this->user(), $selected, $body['tableId'], $body['freeWhenChosen'] ?? null);
        $parties = static fn (array $left): array => Vec\map($left, static fn (array $party): array => ['guestId' => $party['guest']->getId()->toRfc4122(), 'size' => $party['size']]);

        return $this->answered($event, $plan, $done->moved, [
            'noRoom' => $parties($done->noRoom),
            'notComing' => $parties($done->notComing),
            'filledUp' => $done->filledUp,
        ]);
    }

    /** All or nothing: 409 `seating_undo_stale` once any guest moved since or any chair they return to was taken. With `keepTaken`, Assign table's: everyone who can goes back, `stayed` names those whose old chair cannot be had and `changed` those whose seat changed since; a guest off the list since is passed over. */
    #[Route('/api/events/{eventId}/seating-plan/guests/undo', name: 'seating_guests_undo', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function undo(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $plan = $this->plan($event);
        $chair = Type\nullable(Type\shape(['kind' => self::kind(), 'id' => Type\string(), 'seat' => Type\int()]));
        $body = Input::body($request, Type\shape([
            'moves' => Type\vec(Type\shape(['guestId' => Type\string(), 'from' => $chair, 'to' => $chair])),
            'keepTaken' => Type\optional(Type\bool()),
        ]));
        $keepTaken = $body['keepTaken'] ?? false;

        $guests = Dict\from_entries(Vec\map(
            $this->guestRepository->findManyInEvent($event->getId(), Vec\map($body['moves'], static fn (array $move): string => $move['guestId'])),
            static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest],
        ));
        $moves = [];
        $placeGone = [];
        foreach ($body['moves'] as $move) {
            $guest = $guests[$move['guestId']] ?? null;

            if (null === $guest) {
                if ($keepTaken) {
                    continue;
                }

                throw new ApiException(ErrorCode::SeatingUndoStale, 'seating.undo_stale');
            }

            try {
                $moves[] = [
                    'guest' => $guest,
                    'from' => null === $move['from'] ? null : ['place' => $this->guestSeater->placeIn($plan, $move['from']['kind'], $move['from']['id']), 'seat' => $move['from']['seat']],
                    'to' => null === $move['to'] ? null : ['place' => $this->guestSeater->placeIn($plan, $move['to']['kind'], $move['to']['id']), 'seat' => $move['to']['seat']],
                ];
            } catch (ApiException $gone) {
                if (!$keepTaken) {
                    throw new ApiException(ErrorCode::SeatingUndoStale, 'seating.undo_stale', previous: $gone);
                }

                $to = $this->chairIfStillThere($plan, $move['to']);

                if (null !== $to) {
                    $moves[] = ['guest' => $guest, 'from' => null, 'to' => $to];
                    $placeGone[] = $guest;
                } elseif (null !== $move['from']) {
                    $from = $this->chairIfStillThere($plan, $move['from']);
                    $moves[] = ['guest' => $guest, 'from' => $from, 'to' => null];

                    if (null === $from) {
                        $placeGone[] = $guest;
                    }
                }
            }
        }

        if ($keepTaken) {
            $undone = $this->guestSeater->undoWhatCanBe($event, $plan, $this->user(), $moves, $placeGone);
            $ids = static fn (array $guests): array => Vec\map($guests, static fn (Guest $one): string => $one->getId()->toRfc4122());

            return $this->answered($event, $plan, $undone->moved, ['stayed' => $ids($undone->stayed), 'changed' => $ids($undone->changed)]);
        }

        $done = $this->guestSeater->undo($event, $plan, $this->user(), $moves);

        return $this->answered($event, $plan, $done);
    }

    /**
     * @param array{kind: 'table'|'row'|'seat', id: string, seat: int}|null $chair
     *
     * @return array{place: SeatingTable|SeatingRow|SeatingSeat, seat: int}|null
     */
    private function chairIfStillThere(SeatingPlan $plan, ?array $chair): ?array
    {
        if (null === $chair) {
            return null;
        }

        try {
            return ['place' => $this->guestSeater->placeIn($plan, $chair['kind'], $chair['id']), 'seat' => $chair['seat']];
        } catch (ApiException) {
            return null;
        }
    }

    /** @param array<string, mixed> $extra */
    private function answered(Event $event, SeatingPlan $plan, Moved $done, array $extra = []): JsonResponse
    {
        return new JsonResponse(
            [
                'seating' => $this->seatingForViewer->seating($event, $plan, $this->user()),
                'moves' => GuestSeater::refsOf($done),
                'apart' => $done->apart,
                ...$extra,
            ],
            200,
            ['ETag' => EntityTag::of($plan->getVersion())],
        );
    }

    /** @return Type\TypeInterface<'table'|'row'|'seat'> */
    private static function kind(): Type\TypeInterface
    {
        return Type\union(Type\literal_scalar('table'), Type\literal_scalar('row'), Type\literal_scalar('seat'));
    }

    private function guest(Event $event, string $id): Guest
    {
        $guest = Uuid::isValid($id) ? $this->guestRepository->findOneInEvent($event->getId(), Uuid::fromString($id)) : null;

        return $guest ?? throw ApiException::notFound('access.not_found');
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
