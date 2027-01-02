<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Service\Model\PlatePick;
use App\Domain\Service\Model\ServingTable;
use App\Domain\Staff\RosterNames;
use App\Entity\Event;
use App\Entity\GuestRequest;
use App\Entity\PlateChange;
use App\Entity\ServicePlate;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\RealtimeTopic;
use App\Enum\RequestKind;
use App\Enum\ServicePlace;
use App\Http\Access\Grants;
use App\Http\Exception\ApiException;
use App\Locale\VisibleText;
use App\Realtime\RealtimePublisher;
use App\Repository\GuestRequestRepository;
use App\Repository\MenuDishRepository;
use App\Repository\MenuDishVariantRepository;
use App\Repository\ServiceFiringRepository;
use App\Repository\ServicePlateRepository;
use App\Repository\StaffMemberRepository;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** What guests asked for at a table (sc-4023): raised by anyone working the floor, owned by whoever takes it first, and closed Done or Declined by its owner or by service.manage (sc-105569). A moment is the floor lead's: nobody takes it, and only they close it. */
final readonly class GuestRequests
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
        private ServingTables $servingTables,
        private GuestRequestRepository $guestRequestRepository,
        private RosterNames $rosterNames,
        private StaffMemberRepository $staffMemberRepository,
        private RealtimePublisher $realtimePublisher,
        private TranslatorInterface $translator,
        private PlateOptions $plateOptions,
        private OrderMaker $orderMaker,
        private ServiceWrites $serviceWrites,
        private MenuDishRepository $menuDishRepository,
        private MenuDishVariantRepository $menuDishVariantRepository,
        private ServicePlateRepository $servicePlateRepository,
        private ServiceFiringRepository $serviceFiringRepository,
        private ServiceUndo $serviceUndo,
    ) {
    }

    /**
     * @param string|null                                 $seat  a seat's name at the table, or null for the whole table
     * @param array{dish: ?string, variant: ?string}|null $plate Change a plate's new dish and variant, by id
     */
    public function add(Event $event, string $tableKey, ?string $seat, ?RequestKind $kind, string $words, ?array $plate, Grants $grants, User $by): GuestRequest
    {
        $grants->requireServiceAt(ServicePlace::Floor);
        $table = $this->servingTables->find($event, $tableKey) ?? throw ApiException::notFound('access.not_found');
        $words = Str\trim($words);
        $at = null === $seat ? null : Iter\search($table->guests, static fn (array $one): bool => $one['seat'] === $seat);
        $wrong = null === $kind ? ['kind'] : [];

        if (null !== $seat && null === $at) {
            $wrong[] = 'seatInvalid';
        }

        $change = null;

        if (RequestKind::Plate === $kind) {
            $change = $this->plateChange($table, null === $at ? null : $at['seat'], $plate['dish'] ?? null, $plate['variant'] ?? null, $grants, $by);
            $plateWrong = $change instanceof PlatePick ? [] : $change;
            $wrong = [...$wrong, ...Vec\filter($plateWrong, static fn (string $field): bool => 'seat' !== $field || null === $seat || null !== $at)];
        }

        if ('' === $words || VisibleText::tooLong($words, GuestRequest::WORDS_MAX)) {
            $wrong[] = 'words';
        }

        $problems = Vec\map($wrong, fn (string $field): array => match ($field) {
            'kind' => $this->problem('kind', 'service.request_kind_required'),
            'seatInvalid' => $this->problem('seat', 'service.request_seat_invalid'),
            'seat' => $this->problem('seat', 'service.request_seat_required'),
            'dish' => $this->problem('dish', 'service.request_dish_required'),
            default => $this->problem('words', 'service.request_words_invalid'),
        });

        if ([] !== $problems || null === $kind) {
            throw ApiException::validation($problems);
        }

        $request = new GuestRequest($event, $table->key, $seat, $kind, $words, $by, $this->clock->now());

        if ($change instanceof PlatePick && null !== $at) {
            $request->changePlate($at['guest'], $change->dish, $change->variant);
        }

        // In one transaction, so ErasedServiceAttributionListener's lock on the event holds until the request is written.
        $this->entityManager->wrapInTransaction(fn () => $this->entityManager->persist($request));
        $this->nudge($event);

        return $request;
    }

    /** @return PlatePick|list<'seat'|'dish'> what to change to, or each field that is wrong */
    private function plateChange(ServingTable $table, ?string $seatName, ?string $dishId, ?string $variantId, Grants $grants, User $by): PlatePick|array
    {
        $seat = null === $seatName ? null : Iter\search($this->plateOptions->of($table, $grants, $by), static fn (array $one): bool => $one['seat'] === $seatName);
        $open = null === $seat ? [] : Vec\filter($seat['courses'], static fn (array $course): bool => $course['changeable']);

        if ([] === $open) {
            return null === $dishId ? ['seat', 'dish'] : ['seat'];
        }

        $offered = Iter\search(
            Vec\flat_map($open, static fn (array $course): array => $course['dishes']),
            static fn (array $dish): bool => $dish['dish'] === $dishId && $dish['variant'] === $variantId && null === $dish['refused'],
        );
        $eventId = $table->guests[0]['guest']->getEvent()->getId();
        $dish = null === $offered ? null : $this->menuDishRepository->findOneInEvent($eventId, Uuid::fromString($offered['dish']));

        if (null === $offered || null === $dish) {
            return ['dish'];
        }

        $variant = null === $offered['variant'] ? null : $this->menuDishVariantRepository->findOneInEvent($eventId, Uuid::fromString($offered['variant']));

        return new PlatePick($dish, $variant);
    }

    /** @return list<array<string, mixed>> */
    public function plates(Event $event, string $tableKey, Grants $grants, User $viewer): array
    {
        $grants->requireServiceAt(ServicePlace::Floor);
        $table = $this->servingTables->find($event, $tableKey) ?? throw ApiException::notFound('access.not_found');

        return $this->plateOptions->of($table, $grants, $viewer);
    }

    /** The first to take it has it: a request already taken or closed, and a moment, are refused with a 409 and change nothing. */
    public function take(Event $event, string $id, Grants $grants, User $by): GuestRequest
    {
        $grants->requireServiceAt(ServicePlace::Floor);

        $taken = $this->entityManager->wrapInTransaction(function () use ($event, $id, $by): GuestRequest {
            $this->entityManager->lock($event, LockMode::PESSIMISTIC_WRITE);
            $request = $this->guestRequestRepository->findOneInEvent($event, $id) ?? throw ApiException::notFound('access.not_found');
            $this->entityManager->refresh($request);

            if (RequestKind::Moment === $request->getKind()) {
                throw new ApiException(ErrorCode::RequestNotTaken, 'service.request_moment');
            }

            if ($request->isClosed()) {
                throw new ApiException(ErrorCode::RequestAlreadyClosed, 'service.request_closed');
            }

            if ($request->isTaken()) {
                throw new ApiException(ErrorCode::RequestNotTaken, 'service.request_taken');
            }

            $request->take($by, $this->clock->now());
            $this->entityManager->flush();

            return $request;
        });
        $this->nudge($event);

        return $taken;
    }

    /** Done on Change a plate makes the change, after checking the stage and the flags again under the lock; refused, nothing changes and the request stays open (sc-105404). */
    public function finish(Event $event, string $id, Grants $grants, User $by): GuestRequest
    {
        $closing = function (GuestRequest $request) use ($event, $by): void {
            $now = $this->clock->now();

            if (RequestKind::Plate === $request->getKind()) {
                $this->changePlate($event, $request, $now, $by);
            }

            $request->finish($by, $now);
        };
        $plate = RequestKind::Plate === $this->guestRequestRepository->findOneInEvent($event, $id)?->getKind();

        if (!$plate) {
            return $this->close($event, $id, $grants, $by, $closing, needsManageWhenUntaken: true);
        }

        return $this->serviceWrites->write($event, [], fn (): GuestRequest => $this->close($event, $id, $grants, $by, $closing, needsManageWhenUntaken: true));
    }

    private function changePlate(Event $event, GuestRequest $request, DateTimeImmutable $at, User $by): void
    {
        $guest = $request->getPlateGuest();
        $dish = $request->getPlateDish();

        if (null === $guest || null === $dish) {
            throw new ApiException(ErrorCode::DishNotForGuest, 'service.request_dish_not_for_guest');
        }

        $variant = $request->getPlateVariant();
        $blocked = $this->plateOptions->blocked($guest, $dish, $variant);

        if ('stage' === $blocked) {
            throw new ApiException(ErrorCode::PlateStageInvalid, 'service.request_plate_stage');
        }

        if ('flag' === $blocked) {
            throw new ApiException(ErrorCode::DishNotForGuest, 'service.request_dish_not_for_guest');
        }

        $course = $dish->getCourse();
        $this->entityManager->persist(new PlateChange($guest, $dish, $variant, $at, $by));
        $order = Iter\search($this->servicePlateRepository->findOrdersOf($guest), static fn (ServicePlate $plate): bool => $plate->getCourse()->getId()->equals($course->getId()));

        if (null !== $order) {
            $before = ServiceUndo::before(plates: [$order]);
            $this->orderMaker->change($order, $dish, $variant, $at, $by);
            $this->serviceUndo->recorded($event, ServiceSteps::PLATE_CHANGE, $before, ServiceUndo::none(), $by, $at);

            return;
        }

        $table = $this->servingTables->ofGuest($event, $guest);

        if (null !== $table && $guest->hasArrived() && null !== $this->serviceFiringRepository->findOneAt($course, $table->key)) {
            $this->entityManager->flush();
            $this->orderMaker->orderNow($course, $table, $guest, $at, $by);
        }
    }

    /** The reason is checked before anything else, so a blank one is refused with a 422 whoever sends it. */
    public function decline(Event $event, string $id, string $reason, Grants $grants, User $by): GuestRequest
    {
        $grants->requireServiceAt(ServicePlace::Floor);
        $reason = Str\trim($reason);

        if ('' === $reason || VisibleText::tooLong($reason, GuestRequest::WORDS_MAX)) {
            throw ApiException::validation([$this->problem('reason', 'service.request_reason_invalid')]);
        }

        return $this->close($event, $id, $grants, $by, function (GuestRequest $request) use ($reason, $by): void {
            $request->decline($reason, $by, $this->clock->now());
        }, needsManageWhenUntaken: false);
    }

    /**
     * Each request as the caller reads it, oldest first, with the buttons the API lets them press.
     *
     * @return list<array{id: string, table: string, seat: string|null, kind: string, words: string, openedAt: string, takenBy: array{name: string, you: bool}|null, takenAt: string|null, closed: array{outcome: string, by: array{name: string, you: bool}|null, at: string, reason: string|null}|null, plate: array<string, mixed>|null, canTake: bool, canDone: bool, canDecline: bool}>
     */
    public function of(Event $event, Grants $grants, User $viewer): array
    {
        $names = $this->rosterNames->of($event);
        $manage = $grants->holds(Permission::ServiceManage);
        $closesMoments = $this->closesMoments($event, $this->floorLead($event), $viewer, $manage);
        $person = static fn (?User $user): ?array => null === $user ? null : ['name' => $names($user), 'you' => $user->getId()->equals($viewer->getId())];

        $requests = $this->guestRequestRepository->findOnEvent($event);
        $plates = $this->plateCards($requests);

        return Vec\map($requests, function (GuestRequest $request) use ($person, $names, $viewer, $closesMoments, $manage, $plates): array {
            $taker = $request->getTakenBy();
            $closedAt = $request->getClosedAt();
            $plate = $plates[$request->getId()->toRfc4122()] ?? null;

            return [
                'id' => $request->getId()->toRfc4122(),
                'table' => $request->getTableKey(),
                'seat' => $request->getSeat(),
                'kind' => $request->getKind()->value,
                'words' => $request->getWords(),
                'openedAt' => $request->getOpenedAt()->format(\DATE_ATOM),
                'takenBy' => $person($taker),
                'takenAt' => $request->getTakenAt()?->format(\DATE_ATOM),
                'closed' => null === $closedAt ? null : [
                    'outcome' => $request->getOutcome()?->value ?? '',
                    'by' => $person($request->getClosedBy()) ?? ($request->getEvent()->isServiceAttributionErased() ? null : ['name' => $names(null), 'you' => false]),
                    'at' => $closedAt->format(\DATE_ATOM),
                    'reason' => $request->getReason(),
                ],
                'plate' => $plate,
                'canTake' => !$request->isClosed() && !$request->isTaken() && RequestKind::Moment !== $request->getKind(),
                'canDone' => null === ($plate['blocked'] ?? null) && $this->mayClose($request, $viewer, $closesMoments, $manage, needsManageWhenUntaken: true),
                'canDecline' => $this->mayClose($request, $viewer, $closesMoments, $manage, needsManageWhenUntaken: false),
            ];
        });
    }

    /**
     * Each open Change a plate's card, by request id, read for all their guests at once.
     *
     * @param list<GuestRequest> $requests
     *
     * @return array<string, array{course: array{id: string, name: string}, now: array{name: string, variant: ?string}|null, next: array{name: string, variant: ?string}, flags: array<string, mixed>, blocked: ?string}>
     */
    private function plateCards(array $requests): array
    {
        $asked = [];

        foreach ($requests as $request) {
            $guest = $request->getPlateGuest();
            $dish = $request->getPlateDish();

            if (!$request->isClosed() && null !== $guest && null !== $dish) {
                $asked[$request->getId()->toRfc4122()] = ['guest' => $guest, 'dish' => $dish, 'variant' => $request->getPlateVariant()];
            }
        }

        $cards = $this->plateOptions->cards($asked);

        return Dict\map_with_key($asked, static function (string $id, array $one) use ($cards): array {
            $course = $one['dish']->getCourse();

            return [
                'course' => ['id' => $course->getId()->toRfc4122(), 'name' => $course->getName()],
                'now' => $cards[$id]['now'],
                'next' => ['name' => $one['dish']->getName(), 'variant' => $one['variant']?->getName()],
                'flags' => $cards[$id]['flags'],
                'blocked' => $cards[$id]['blocked'],
            ];
        });
    }

    /**
     * The first close wins: a request already closed is refused with a 409. Who may close is checked on the request as it stands under the lock.
     *
     * @param Closure(GuestRequest): void $closing
     */
    private function close(Event $event, string $id, Grants $grants, User $by, Closure $closing, bool $needsManageWhenUntaken): GuestRequest
    {
        $grants->requireServiceAt(ServicePlace::Floor);

        $closed = $this->entityManager->wrapInTransaction(function () use ($event, $id, $grants, $by, $closing, $needsManageWhenUntaken): GuestRequest {
            $this->entityManager->lock($event, LockMode::PESSIMISTIC_WRITE);
            $request = $this->guestRequestRepository->findOneInEvent($event, $id) ?? throw ApiException::notFound('access.not_found');
            $this->entityManager->refresh($request);
            $manage = $grants->holds(Permission::ServiceManage);
            $lead = $this->floorLead($event);
            $closesMoments = $this->closesMoments($event, $lead, $by, $manage);

            if (RequestKind::Moment === $request->getKind() && !$closesMoments) {
                throw ApiException::forbidden(null === $lead ? 'service.request_moment_manage' : 'service.request_moment_lead');
            }

            if ($request->isClosed()) {
                throw new ApiException(ErrorCode::RequestNotClosed, 'service.request_closed');
            }

            if (!$this->mayClose($request, $by, $closesMoments, $manage, $needsManageWhenUntaken)) {
                throw ApiException::forbidden(null === $request->getTakenBy() ? 'service.request_done_needs_manage' : 'service.request_not_yours');
            }

            $closing($request);
            $this->entityManager->flush();

            return $request;
        });
        $this->nudge($event);

        return $closed;
    }

    /** A moment is closed by whoever closes moments. Otherwise its taker closes it, anyone with service.manage closes any, one whose taker is erased (sc-207713) is closed by anyone working the floor, and one nobody has taken is declined by anyone working the floor and marked Done only with service.manage. */
    private function mayClose(GuestRequest $request, User $user, bool $closesMoments, bool $manage, bool $needsManageWhenUntaken): bool
    {
        if ($request->isClosed()) {
            return false;
        }

        if (RequestKind::Moment === $request->getKind()) {
            return $closesMoments;
        }

        $taker = $request->getTakenBy();

        if (null !== $taker && $taker->getId()->equals($user->getId())) {
            return true;
        }

        return $manage || (null === $taker && ($request->isTaken() || !$needsManageWhenUntaken));
    }

    private function floorLead(Event $event): ?StaffMember
    {
        return Iter\search($this->staffMemberRepository->findOnEvent($event), static fn (StaffMember $one): bool => $one->isFloorLead());
    }

    /** sc-114604: a moment is the floor lead's alone, and while nobody leads the floor it falls to service.manage. */
    private function closesMoments(Event $event, ?StaffMember $lead, User $user, bool $manage): bool
    {
        return null === $lead ? $manage : $this->rosterNames->isTheirs($event, $user)($lead);
    }

    private function nudge(Event $event): void
    {
        $this->realtimePublisher->publish(RealtimeTopic::EventService, $event->getId()->toRfc4122(), ['requests' => true]);
    }

    /** @return array{propertyPath: string, message: string, code: string} */
    private function problem(string $field, string $message): array
    {
        return ['propertyPath' => $field, 'message' => $this->translator->trans($message), 'code' => ErrorCode::ValidationFailed->value];
    }
}
