<?php

declare(strict_types=1);

namespace App\Domain\Service\Controller;

use App\Domain\Service\FloorRead;
use App\Domain\Service\GuestRequests;
use App\Domain\Service\Model\Expected;
use App\Domain\Service\QuickWords;
use App\Domain\Service\RunOuts;
use App\Domain\Service\ServiceRead;
use App\Domain\Service\ServiceSteps;
use App\Domain\Service\ServiceTaps;
use App\Domain\Staff\Station\KitchenStationList;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\ServicePlate;
use App\Entity\ServiceTray;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\HeldChoice;
use App\Enum\ItemMark;
use App\Enum\ItemState;
use App\Enum\Permission;
use App\Enum\PlateStage;
use App\Enum\RequestKind;
use App\Enum\SentBackReason;
use App\Enum\ServicePlace;
use App\Http\Access\Grants;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\InThisEvent;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Realtime\SubscriberTokenIssuer;
use App\Repository\EventRepository;
use App\Repository\ServicePlateRepository;
use App\Repository\ServiceTrayRepository;
use Closure;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** A service (sc-4005): one read per course, and the steps that move plates. Each write answers the course's read as the caller sees it, and carries a key and what its tap saw (sc-4028). */
final readonly class ServiceController
{
    public function __construct(
        private Security $security,
        private MembershipDirectoryInterface $membershipDirectory,
        private EventRepository $eventRepository,
        private ServicePlateRepository $servicePlateRepository,
        private ServiceTrayRepository $serviceTrayRepository,
        private ServiceRead $serviceRead,
        private ServiceSteps $serviceSteps,
        private SubscriberTokenIssuer $subscriberTokenIssuer,
        private ServiceTaps $serviceTaps,
        private FloorRead $floorRead,
        private KitchenStationList $kitchenStationList,
        private GuestRequests $guestRequests,
        private QuickWords $quickWords,
        private RunOuts $runOuts,
    ) {
    }

    #[Route('/api/events/{eventId}/service/course/{courseId}', name: 'service_read', methods: ['GET'])]
    #[InEvent(Permission::ServiceWork)]
    public function read(#[InThisEvent('courseId')] MenuCourse $course): JsonResponse
    {
        return $this->answered($course);
    }

    /** Floor (sc-4021): refused to the pass's level alone. */
    #[Route('/api/events/{eventId}/service/floor', name: 'service_floor', methods: ['GET'])]
    #[InEvent(Permission::ServiceWork)]
    public function floor(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);

        return new JsonResponse($this->floorRead->of($event, $this->grants($event), $this->user()));
    }

    /** What Change a plate may give each seat at a table (sc-105404): its guest's flags, and each course with the dishes it can still change to. */
    #[Route('/api/events/{eventId}/service/requests/plates', name: 'service_request_plates', methods: ['GET'])]
    #[InEvent(Permission::ServiceWork)]
    public function plates(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);

        return new JsonResponse(['seats' => $this->guestRequests->plates($event, $request->query->getString('table'), $this->grants($event), $this->user())]);
    }

    /** Add request's quick words (sc-120206), read once when the form opens. */
    #[Route('/api/events/{eventId}/service/requests/quick-words', name: 'service_request_quick_words', methods: ['GET'])]
    #[InEvent(Permission::ServiceWork)]
    public function quickWords(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);

        return new JsonResponse(['words' => $this->quickWords->of($event, $this->grants($event))]);
    }

    /** `seat` is a seat's name at the table, or null for the whole table; Change a plate also sends `dish` and `variant` by id (sc-105404). Each missing field is named. */
    #[Route('/api/events/{eventId}/service/requests', name: 'service_request_add', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function addRequest(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $body = Input::body($request, Type\shape([
            'table' => Type\string(),
            'seat' => Type\optional(Type\nullable(Type\string())),
            'kind' => Type\nullable(Type\string()),
            'words' => Type\string(),
            'dish' => Type\optional(Type\nullable(Type\string())),
            'variant' => Type\optional(Type\nullable(Type\string())),
        ]));
        $plate = ['dish' => $body['dish'] ?? null, 'variant' => $body['variant'] ?? null];
        $added = $this->guestRequests->add($event, $body['table'], $body['seat'] ?? null, null === $body['kind'] ? null : RequestKind::tryFrom($body['kind']), $body['words'], $plate, $this->grants($event), $this->user());

        return new JsonResponse(['id' => $added->getId()->toRfc4122(), 'requests' => $this->guestRequests->of($event, $this->grants($event), $this->user())], Response::HTTP_CREATED);
    }

    #[Route('/api/events/{eventId}/service/requests/{requestId}/taken', name: 'service_request_take', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function takeRequest(string $eventId, string $requestId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->guestRequests->take($event, $requestId, $this->grants($event), $this->user());

        return new JsonResponse(['requests' => $this->guestRequests->of($event, $this->grants($event), $this->user())]);
    }

    #[Route('/api/events/{eventId}/service/requests/{requestId}/done', name: 'service_request_done', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function finishRequest(string $eventId, string $requestId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->guestRequests->finish($event, $requestId, $this->grants($event), $this->user());

        return new JsonResponse(['requests' => $this->guestRequests->of($event, $this->grants($event), $this->user())]);
    }

    #[Route('/api/events/{eventId}/service/requests/{requestId}/declined', name: 'service_request_decline', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function declineRequest(Request $request, string $eventId, string $requestId): JsonResponse
    {
        $event = $this->event($eventId);
        $body = Input::body($request, Type\shape(['reason' => Type\string()]));
        $this->guestRequests->decline($event, $requestId, $body['reason'], $this->grants($event), $this->user());

        return new JsonResponse(['requests' => $this->guestRequests->of($event, $this->grants($event), $this->user())]);
    }

    /** Kitchen stations open with the pass (sc-4002), so working only the floor is refused here (sc-4015). */
    #[Route('/api/events/{eventId}/service/stations', name: 'service_stations', methods: ['GET'])]
    #[InEvent(Permission::ServiceWork)]
    public function stations(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->grants($event)->requireServiceAt(ServicePlace::Pass);

        return new JsonResponse($this->kitchenStationList->of($event, $this->user()));
    }

    #[Route('/api/events/{eventId}/service/subscriptions', name: 'service_subscribe', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function subscribe(string $eventId): JsonResponse
    {
        $issued = $this->subscriberTokenIssuer->issueForEventService($this->event($eventId)->getId());

        return new JsonResponse(['token' => $issued->token, 'expiresAt' => $issued->expiresAt->format(\DATE_ATOM)]);
    }

    /** `readyIn` is 5, 10, 15 or null, and only with `preparing`. */
    #[Route('/api/events/{eventId}/service/course/{courseId}/items', name: 'service_item', methods: ['PUT'])]
    #[InEvent(Permission::ServiceWork)]
    public function item(Request $request, #[InThisEvent('courseId')] MenuCourse $course): JsonResponse
    {
        return $this->tapped($request, $course->getEvent(), function () use ($request, $course): JsonResponse {
            $body = Input::body($request, Type\shape(['item' => Type\string(), 'state' => Type\backed_enum(ItemState::class), 'readyIn' => Type\optional(Type\nullable(Type\int())), 'expected' => self::expectedShape()]));
            $this->serviceSteps->markItem($course, $body['item'], $body['state'], $body['readyIn'] ?? null, self::expected($body, 'item'), $this->grants($course->getEvent()), $this->user());

            return $this->answered($course);
        });
    }

    /** An item run out, marked available again: at its station, or on the choice panel with service.manage (sc-59384). */
    #[Route('/api/events/{eventId}/service/course/{courseId}/items/available', name: 'service_item_available', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function available(Request $request, #[InThisEvent('courseId')] MenuCourse $course): JsonResponse
    {
        return $this->tapped($request, $course->getEvent(), function () use ($request, $course): JsonResponse {
            $body = Input::body($request, Type\shape(['item' => Type\string(), 'expected' => self::expectedShape()]));
            $this->serviceSteps->markAvailable($course, $body['item'], $this->grants($course->getEvent()), $this->user());

            return $this->answered($course);
        });
    }

    /** The choice panel for an item run out (sc-59384), for service.manage. */
    #[Route('/api/events/{eventId}/service/course/{courseId}/items/choices', name: 'service_item_choices', methods: ['GET'])]
    #[InEvent(Permission::ServiceWork)]
    public function choices(Request $request, #[InThisEvent('courseId')] MenuCourse $course): JsonResponse
    {
        $this->grants($course->getEvent())->require(Permission::ServiceManage);

        return new JsonResponse($this->runOuts->panel($course, $request->query->getString('item')));
    }

    /** What guests get in place of an item run out (sc-59384): `with` an item of the course or null for without; `guest` for one guest, or none for everyone it covers. */
    #[Route('/api/events/{eventId}/service/course/{courseId}/items/replacements', name: 'service_item_replace', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function replace(Request $request, #[InThisEvent('courseId')] MenuCourse $course): JsonResponse
    {
        return $this->tapped($request, $course->getEvent(), function () use ($request, $course): JsonResponse {
            $body = Input::body($request, Type\shape(['item' => Type\string(), 'with' => Type\nullable(Type\string()), 'guest' => Type\optional(Type\nullable(Type\string())), 'expected' => self::expectedShape()]));
            $changed = $this->serviceSteps->replace($course, $body['item'], $body['with'], $body['guest'] ?? null, $this->grants($course->getEvent()), $this->user());

            return $this->answered($course, extra: ['changed' => $changed]);
        });
    }

    /** Guests asked at their tables what they have in place of an item run out (sc-59426): `guest` for one guest, or none for each guest waiting, and the ask stands. */
    #[Route('/api/events/{eventId}/service/course/{courseId}/items/asks', name: 'service_item_ask', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function ask(Request $request, #[InThisEvent('courseId')] MenuCourse $course): JsonResponse
    {
        return $this->tapped($request, $course->getEvent(), function () use ($request, $course): JsonResponse {
            $body = Input::body($request, Type\shape(['item' => Type\string(), 'guest' => Type\optional(Type\nullable(Type\string())), 'expected' => self::expectedShape()]));
            $asked = $this->serviceSteps->ask($course, $body['item'], $body['guest'] ?? null, $this->grants($course->getEvent()), $this->user());

            return $this->answered($course, extra: ['asked' => $asked]);
        });
    }

    /** A guest's answer at their table (sc-59426), or a change to it: `with` an item of the course, or null for without. */
    #[Route('/api/events/{eventId}/service/course/{courseId}/items/answers', name: 'service_item_answer', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function answer(Request $request, #[InThisEvent('courseId')] MenuCourse $course): JsonResponse
    {
        return $this->tapped($request, $course->getEvent(), function () use ($request, $course): JsonResponse {
            $body = Input::body($request, Type\shape(['item' => Type\string(), 'guest' => Type\string(), 'with' => Type\nullable(Type\string()), 'expected' => self::expectedShape()]));
            $this->serviceSteps->answer($course, $body['item'], $body['guest'], $body['with'], $this->grants($course->getEvent()), $this->user());

            return $this->answered($course);
        });
    }

    #[Route('/api/events/{eventId}/service/plates/{plateId}/choice', name: 'service_choice', methods: ['PUT'])]
    #[InEvent(Permission::ServiceWork)]
    public function choice(Request $request, string $eventId, string $plateId): JsonResponse
    {
        $plate = $this->plate($eventId, $plateId);

        return $this->tapped($request, $plate->getEvent(), function () use ($request, $plate): JsonResponse {
            $body = Input::body($request, Type\shape(['choice' => Type\backed_enum(HeldChoice::class), 'expected' => self::expectedShape()]));
            $this->serviceSteps->choose($plate, $body['choice'], self::expected($body, 'plates'), $this->grants($plate->getEvent()), $this->user());

            return $this->answered($plate->getCourse());
        });
    }

    /** `table` is a table's key from the read. */
    #[Route('/api/events/{eventId}/service/course/{courseId}/trays', name: 'service_tray_start', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function start(Request $request, #[InThisEvent('courseId')] MenuCourse $course): JsonResponse
    {
        $body = Input::body($request, Type\shape(['table' => Type\string()]));
        $tray = $this->serviceSteps->start($course, $body['table'], $this->grants($course->getEvent()), $this->user());

        return $this->answered($course, Response::HTTP_CREATED, ['trayId' => $tray->getId()->toRfc4122()]);
    }

    /** `mark` is on, notOn, bringAfter, or null to clear it. */
    #[Route('/api/events/{eventId}/service/trays/{trayId}/marks', name: 'service_tray_mark', methods: ['PUT'])]
    #[InEvent(Permission::ServiceWork)]
    public function mark(Request $request, string $eventId, string $trayId): JsonResponse
    {
        $tray = $this->tray($eventId, $trayId);

        return $this->tapped($request, $tray->getEvent(), function () use ($request, $eventId, $tray): JsonResponse {
            $body = Input::body($request, Type\shape(['plateId' => Type\string(), 'item' => Type\string(), 'mark' => Type\nullable(Type\backed_enum(ItemMark::class)), 'expected' => self::expectedShape()]));
            $this->serviceSteps->mark($tray, $this->plate($eventId, $body['plateId']), $body['item'], $body['mark'], self::expected($body, 'plates'), $this->grants($tray->getEvent()), $this->user());

            return $this->answered($tray->getCourse());
        });
    }

    #[Route('/api/events/{eventId}/service/trays/{trayId}/check', name: 'service_tray_check', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function check(Request $request, string $eventId, string $trayId): JsonResponse
    {
        $tray = $this->tray($eventId, $trayId);

        return $this->tapped($request, $tray->getEvent(), function () use ($request, $tray): JsonResponse {
            $this->serviceSteps->check($tray, self::expected(self::expectedBody($request), 'plates'), $this->grants($tray->getEvent()), $this->user());

            return $this->answered($tray->getCourse());
        });
    }

    #[Route('/api/events/{eventId}/service/trays/{trayId}/plates/{plateId}', name: 'service_tray_take_off', methods: ['DELETE'])]
    #[InEvent(Permission::ServiceWork)]
    public function takeOff(Request $request, string $eventId, string $trayId, string $plateId): JsonResponse
    {
        $tray = $this->tray($eventId, $trayId);

        return $this->tapped($request, $tray->getEvent(), function () use ($request, $eventId, $tray, $plateId): JsonResponse {
            $this->serviceSteps->takeOff($tray, $this->plate($eventId, $plateId), self::expected(self::expectedBody($request), 'plates'), $this->grants($tray->getEvent()), $this->user());

            return $this->answered($tray->getCourse());
        });
    }

    #[Route('/api/events/{eventId}/service/trays/{trayId}/take-to-table', name: 'service_tray_take', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function takeToTable(Request $request, string $eventId, string $trayId): JsonResponse
    {
        $tray = $this->tray($eventId, $trayId);

        return $this->tapped($request, $tray->getEvent(), function () use ($request, $tray): JsonResponse {
            $this->serviceSteps->takeToTable($tray, self::expected(self::expectedBody($request), 'plates'), $this->grants($tray->getEvent()), $this->user());

            return $this->answered($tray->getCourse());
        });
    }

    #[Route('/api/events/{eventId}/service/trays/{trayId}/plates/{plateId}/served', name: 'service_tray_tick', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function tick(Request $request, string $eventId, string $trayId, string $plateId): JsonResponse
    {
        $tray = $this->tray($eventId, $trayId);

        return $this->tapped($request, $tray->getEvent(), function () use ($request, $eventId, $tray, $plateId): JsonResponse {
            $this->serviceSteps->tick($tray, $this->plate($eventId, $plateId), self::expected(self::expectedBody($request), 'plates'), $this->grants($tray->getEvent()), $this->user());

            return $this->answered($tray->getCourse());
        });
    }

    #[Route('/api/events/{eventId}/service/trays/{trayId}/all-served', name: 'service_tray_all_served', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function allServed(Request $request, string $eventId, string $trayId): JsonResponse
    {
        $tray = $this->tray($eventId, $trayId);

        return $this->tapped($request, $tray->getEvent(), function () use ($request, $tray): JsonResponse {
            $counts = $this->serviceSteps->allServed($tray, self::expected(self::expectedBody($request), 'plates'), $this->grants($tray->getEvent()), $this->user());

            return $this->answered($tray->getCourse(), Response::HTTP_OK, $counts);
        });
    }

    /** Pause the tray (sc-1361): kept offline like any other step, as Carry on is. A lead's from How it's going sends `waiter`, the one the lead saw on it (sc-34107). */
    #[Route('/api/events/{eventId}/service/trays/{trayId}/pause', name: 'service_tray_pause', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function pause(Request $request, string $eventId, string $trayId): JsonResponse
    {
        return $this->paused($request, $eventId, $trayId, true);
    }

    #[Route('/api/events/{eventId}/service/trays/{trayId}/pause', name: 'service_tray_carry_on', methods: ['DELETE'])]
    #[InEvent(Permission::ServiceWork)]
    public function carryOn(Request $request, string $eventId, string $trayId): JsonResponse
    {
        return $this->paused($request, $eventId, $trayId, false);
    }

    /** A lead's Give to… (sc-34107): `to` is the user it goes to, `waiter` the one the lead saw on it. Never kept offline. */
    #[Route('/api/events/{eventId}/service/trays/{trayId}/give', name: 'service_tray_give', methods: ['POST'])]
    #[InEvent(Permission::ServiceManage)]
    public function give(Request $request, string $eventId, string $trayId): JsonResponse
    {
        $tray = $this->tray($eventId, $trayId);
        $body = Input::body($request, Type\shape(['to' => Type\string(), 'waiter' => Type\string()]));
        $this->serviceSteps->give($tray, $body['to'], $body['waiter'], $this->grants($tray->getEvent()), $this->user());

        return $this->answered($tray->getCourse());
    }

    /** `waiterId` is the caller's own user id: nobody sets another waiter's number (sc-1361). */
    #[Route('/api/events/{eventId}/service/waiters/{waiterId}/plates-per-trip', name: 'service_plates_per_trip', methods: ['PUT'])]
    #[InEvent(Permission::ServiceWork)]
    public function platesPerTrip(Request $request, string $eventId, string $waiterId): JsonResponse
    {
        $event = $this->event($eventId);

        return $this->tapped($request, $event, function () use ($request, $event, $waiterId): JsonResponse {
            $body = Input::body($request, Type\shape(['plates' => Type\int(), 'expected' => self::expectedShape()]));
            $this->serviceSteps->setPlatesPerTrip($event, $waiterId, $body['plates'], $this->grants($event), $this->user());

            return new JsonResponse(['plates' => $body['plates']]);
        });
    }

    #[Route('/api/events/{eventId}/service/plates/{plateId}/sent-back', name: 'service_send_back', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function sendBack(Request $request, string $eventId, string $plateId): JsonResponse
    {
        $plate = $this->plate($eventId, $plateId);

        return $this->tapped($request, $plate->getEvent(), function () use ($request, $plate): JsonResponse {
            $body = Input::body($request, Type\shape(['reason' => Type\backed_enum(SentBackReason::class), 'expected' => self::expectedShape()]));
            $this->serviceSteps->sendBack($plate, $body['reason'], self::expected($body, 'plates'), $this->grants($plate->getEvent()), $this->user());

            return $this->answered($plate->getCourse());
        });
    }

    /** `subject` is a plate's, a tray's or an item's id. */
    #[Route('/api/events/{eventId}/service/undo', name: 'service_undo', methods: ['POST'])]
    #[InEvent(Permission::ServiceWork)]
    public function undo(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);

        return $this->tapped($request, $event, function () use ($request, $event): JsonResponse {
            $body = Input::body($request, Type\shape(['subject' => Type\string(), 'expected' => self::expectedShape()]));
            $this->serviceSteps->undo($event, $body['subject'], self::expected($body, null), $this->grants($event), $this->user());

            return new JsonResponse(null, Response::HTTP_NO_CONTENT);
        });
    }

    private function paused(Request $request, string $eventId, string $trayId, bool $paused): JsonResponse
    {
        $tray = $this->tray($eventId, $trayId);

        return $this->tapped($request, $tray->getEvent(), function () use ($request, $tray, $paused): JsonResponse {
            $body = $paused
                ? Input::body($request, Type\shape(['expected' => self::expectedShape(), 'waiter' => Type\optional(Type\string())]))
                : self::expectedBody($request);
            $waiter = $paused ? $body['waiter'] ?? null : null;
            $this->serviceSteps->pause($tray, $paused, self::expected($body, 'plates'), $this->grants($tray->getEvent()), $this->user(), $waiter);

            return $this->answered($tray->getCourse());
        });
    }

    /**
     * A key and an answer kept for it: the same key again gets the first answer and changes nothing.
     *
     * @param Closure(): JsonResponse $write
     */
    private function tapped(Request $request, Event $event, Closure $write): JsonResponse
    {
        $user = $this->user();
        $sent = $this->serviceTaps->sent($request, $user);

        return $this->serviceTaps->once($event, $user, $sent, $write);
    }

    /** @return Type\TypeInterface<array{plates?: array<string, PlateStage>, item?: ItemState}|null> */
    private static function expectedShape(): Type\TypeInterface
    {
        return Type\optional(Type\nullable(Type\shape(['plates' => Type\optional(Type\dict(Type\string(), Type\backed_enum(PlateStage::class))), 'item' => Type\optional(Type\backed_enum(ItemState::class))])));
    }

    /** @return array{expected?: array{plates?: array<string, PlateStage>, item?: ItemState}|null} */
    private static function expectedBody(Request $request): array
    {
        return Input::body($request, Type\shape(['expected' => self::expectedShape()]));
    }

    /**
     * @param array{expected?: array{plates?: array<string, PlateStage>, item?: ItemState}|null, ...} $body
     * @param 'plates'|'item'|null                                                                    $wanted null when either will do
     */
    private static function expected(array $body, ?string $wanted): Expected
    {
        $saw = $body['expected'] ?? null;
        $expected = new Expected($saw['plates'] ?? null, $saw['item'] ?? null);
        $missing = match ($wanted) {
            'plates' => null === $expected->plates,
            'item' => null === $expected->item,
            null => null === $expected->plates && null === $expected->item,
        };

        if ($missing) {
            throw new ApiException(ErrorCode::ExpectedRequired, 'service.expected_required');
        }

        return $expected;
    }

    /** @param array<string, mixed> $extra */
    private function answered(MenuCourse $course, int $status = Response::HTTP_OK, array $extra = []): JsonResponse
    {
        return new JsonResponse([...$extra, 'service' => $this->serviceRead->of($course, ['grants' => $this->grants($course->getEvent()), 'user' => $this->user()])], $status);
    }

    private function grants(Event $event): Grants
    {
        return $this->membershipDirectory->grantsOnEvent($this->user(), $event->getOrganisation()->getId(), $event->getId()) ?? Grants::only([]);
    }

    private function event(string $id): Event
    {
        return $this->eventRepository->find($id) ?? throw ApiException::notFound('access.not_found');
    }

    private function plate(string $eventId, string $plateId): ServicePlate
    {
        return $this->servicePlateRepository->findOneInEvent($this->event($eventId), $plateId) ?? throw ApiException::notFound('access.not_found');
    }

    private function tray(string $eventId, string $trayId): ServiceTray
    {
        return $this->serviceTrayRepository->findOneInEvent($this->event($eventId), $trayId) ?? throw ApiException::notFound('access.not_found');
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
