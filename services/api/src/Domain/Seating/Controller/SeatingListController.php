<?php

declare(strict_types=1);

namespace App\Domain\Seating\Controller;

use App\Domain\Seating\Http\SeatingForViewer;
use App\Domain\Seating\PastedList\ListSeater;
use App\Entity\Event;
use App\Entity\SeatingListSave;
use App\Entity\SeatingPlan;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Http\IdempotencyKey;
use App\Http\Input;
use App\Repository\EventRepository;
use App\Repository\SeatingPlanRepository;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** Seat from a list (sc-214481): the pasted text stays on the device, and only the people and tables it matched are sent. */
final readonly class SeatingListController
{
    /** A list of 1,000 names, and the companions who come with them. */
    public const int MOST_PEOPLE = 5000;

    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private SeatingPlanRepository $seatingPlanRepository,
        private ListSeater $listSeater,
        private SeatingForViewer $seatingForViewer,
    ) {
    }

    /** Everyone or nobody, answering `moves` for `guests/undo` with `keepTaken`. Each table has the `name` the check showed, and each person `at`, the place they sat at then. Refused 409 `seating_list_changed`, `changes` naming each difference. The same Idempotency-Key again answers as it first did. */
    #[Route('/api/events/{eventId}/seating-plan/guests/seat-list', name: 'seating_guests_seat_list', methods: ['POST'])]
    #[InEvent(Permission::SeatingManage)]
    public function seat(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $plan = $this->plan($event);
        $tables = Input::body($request, Type\shape(['tables' => Type\vec(Type\shape([
            'tableId' => Type\string(),
            'name' => Type\string(),
            'people' => Type\vec(Type\shape(['guestId' => Type\string(), 'at' => Type\nullable(Type\string())])),
        ]))]))['tables'];
        $sent = IdempotencyKey::sent($request, SeatingListSave::KEY_MAXIMUM, 'seating.list_key_required');
        self::refuseUnlessOnce($tables);

        $save = $this->listSeater->seat($event, $plan, $this->user(), $sent, $tables);

        return new JsonResponse(
            ['seating' => $this->seatingForViewer->seating($event, $plan, $this->user()), 'moves' => $save->getMoves(), 'apart' => $save->isApart()],
            200,
            ['ETag' => EntityTag::of($plan->getVersion())],
        );
    }

    /** @param list<array{tableId: string, name: string, people: list<array{guestId: string, at: ?string}>}> $tables */
    private static function refuseUnlessOnce(array $tables): void
    {
        $people = Vec\flat_map($tables, static fn (array $one): array => Vec\map($one['people'], static fn (array $person): string => $person['guestId']));
        $ids = Vec\map($tables, static fn (array $one): string => $one['tableId']);

        if (Iter\count($people) > self::MOST_PEOPLE) {
            throw ApiException::validation([[
                'propertyPath' => 'tables',
                'message' => 'validation.seating_list_too_many',
                'code' => ErrorCode::ValidationFailed->value,
                'parameters' => ['{most}' => self::MOST_PEOPLE],
            ]]);
        }

        if (Iter\count(Vec\unique($people)) !== Iter\count($people) || Iter\count(Vec\unique($ids)) !== Iter\count($ids)) {
            throw ApiException::validation([[
                'propertyPath' => 'tables',
                'message' => 'validation.seating_list_twice',
                'code' => ErrorCode::ValidationFailed->value,
            ]]);
        }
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
