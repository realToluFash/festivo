<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Staff\RosterNames;
use App\Entity\Event;
use App\Entity\GuestRequest;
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
use App\Repository\StaffMemberRepository;
use Closure;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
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
    ) {
    }

    /** @param string|null $seat a seat's name at the table, or null for the whole table */
    public function add(Event $event, string $tableKey, ?string $seat, ?RequestKind $kind, string $words, Grants $grants, User $by): GuestRequest
    {
        $grants->requireServiceAt(ServicePlace::Floor);
        $table = $this->servingTables->find($event, $tableKey) ?? throw ApiException::notFound('access.not_found');
        $words = Str\trim($words);
        $problems = [];

        if (null === $kind) {
            $problems[] = $this->problem('kind', 'service.request_kind_required');
        }

        if ('' === $words || VisibleText::tooLong($words, GuestRequest::WORDS_MAX)) {
            $problems[] = $this->problem('words', 'service.request_words_invalid');
        }

        if (null !== $seat && !Iter\any($table->guests, static fn (array $at): bool => $at['seat'] === $seat)) {
            $problems[] = $this->problem('seat', 'service.request_seat_invalid');
        }

        if ([] !== $problems || null === $kind) {
            throw ApiException::validation($problems);
        }

        $request = new GuestRequest($event, $table->key, $seat, $kind, $words, $by, $this->clock->now());
        $this->entityManager->persist($request);
        $this->entityManager->flush();
        $this->nudge($event);

        return $request;
    }

    /** The first to take it has it: a request already taken, and a moment, are refused with a 409 and change nothing. */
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

            if (null !== $request->getTakenBy() || $request->isClosed()) {
                throw new ApiException(ErrorCode::RequestNotTaken, 'service.request_taken');
            }

            $request->take($by, $this->clock->now());
            $this->entityManager->flush();

            return $request;
        });
        $this->nudge($event);

        return $taken;
    }

    public function finish(Event $event, string $id, Grants $grants, User $by): GuestRequest
    {
        return $this->close($event, $id, $grants, $by, function (GuestRequest $request) use ($by): void {
            $request->finish($by, $this->clock->now());
        }, needsManageWhenUntaken: true);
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
     * @return list<array{id: string, table: string, seat: string|null, kind: string, words: string, openedAt: string, takenBy: array{name: string, you: bool}|null, takenAt: string|null, closed: array{outcome: string, by: array{name: string, you: bool}|null, at: string, reason: string|null}|null, canTake: bool, canDone: bool, canDecline: bool}>
     */
    public function of(Event $event, Grants $grants, User $viewer): array
    {
        $names = $this->rosterNames->of($event);
        $leads = $this->leadsFloor($event, $viewer);
        $manage = $grants->holds(Permission::ServiceManage);
        $person = static fn (?User $user): ?array => null === $user ? null : ['name' => $names($user), 'you' => $user->getId()->equals($viewer->getId())];

        return Vec\map($this->guestRequestRepository->findOnEvent($event), function (GuestRequest $request) use ($person, $viewer, $leads, $manage): array {
            $taker = $request->getTakenBy();
            $closedAt = $request->getClosedAt();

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
                    'by' => $person($request->getClosedBy()),
                    'at' => $closedAt->format(\DATE_ATOM),
                    'reason' => $request->getReason(),
                ],
                'canTake' => !$request->isClosed() && null === $taker && RequestKind::Moment !== $request->getKind(),
                'canDone' => $this->mayClose($request, $viewer, $leads, $manage, needsManageWhenUntaken: true),
                'canDecline' => $this->mayClose($request, $viewer, $leads, $manage, needsManageWhenUntaken: false),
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
            $leads = $this->leadsFloor($event, $by);

            if (RequestKind::Moment === $request->getKind() && !$leads) {
                throw ApiException::forbidden('service.request_moment_lead');
            }

            if ($request->isClosed()) {
                throw new ApiException(ErrorCode::RequestNotClosed, 'service.request_closed');
            }

            if (!$this->mayClose($request, $by, $leads, $grants->holds(Permission::ServiceManage), $needsManageWhenUntaken)) {
                throw ApiException::forbidden(null === $request->getTakenBy() ? 'service.request_done_needs_manage' : 'service.request_not_yours');
            }

            $closing($request);
            $this->entityManager->flush();

            return $request;
        });
        $this->nudge($event);

        return $closed;
    }

    /** A moment is the floor lead's alone. Otherwise its taker closes it, anyone with service.manage closes any, and one nobody has taken is declined by anyone working the floor and marked Done only with service.manage. */
    private function mayClose(GuestRequest $request, User $user, bool $leads, bool $manage, bool $needsManageWhenUntaken): bool
    {
        if ($request->isClosed()) {
            return false;
        }

        if (RequestKind::Moment === $request->getKind()) {
            return $leads;
        }

        $taker = $request->getTakenBy();

        if (null !== $taker && $taker->getId()->equals($user->getId())) {
            return true;
        }

        return $manage || (null === $taker && !$needsManageWhenUntaken);
    }

    private function leadsFloor(Event $event, User $user): bool
    {
        $lead = Iter\search($this->staffMemberRepository->findOnEvent($event), static fn (StaffMember $one): bool => $one->isFloorLead());

        return null !== $lead && $this->rosterNames->isTheirs($event, $user)($lead);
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
