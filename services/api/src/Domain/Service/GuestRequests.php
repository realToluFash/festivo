<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Staff\RosterNames;
use App\Entity\Event;
use App\Entity\GuestRequest;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\RealtimeTopic;
use App\Enum\RequestKind;
use App\Enum\ServicePlace;
use App\Http\Access\Grants;
use App\Http\Exception\ApiException;
use App\Locale\VisibleText;
use App\Realtime\RealtimePublisher;
use App\Repository\GuestRequestRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/** What guests asked for at a table (sc-4023): raised by anyone working the floor, owned by whoever takes it first. A moment is the floor lead's and nobody takes it. */
final readonly class GuestRequests
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
        private ServingTables $servingTables,
        private GuestRequestRepository $guestRequestRepository,
        private RosterNames $rosterNames,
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

            if (null !== $request->getTakenBy()) {
                throw new ApiException(ErrorCode::RequestNotTaken, 'service.request_taken');
            }

            $request->take($by, $this->clock->now());
            $this->entityManager->flush();

            return $request;
        });
        $this->nudge($event);

        return $taken;
    }

    /**
     * Each request as the caller reads it, oldest first.
     *
     * @return list<array{id: string, table: string, seat: string|null, kind: string, words: string, openedAt: string, takenBy: array{name: string, you: bool}|null, takenAt: string|null, canTake: bool}>
     */
    public function of(Event $event, User $viewer): array
    {
        $names = $this->rosterNames->of($event);

        return Vec\map($this->guestRequestRepository->findOnEvent($event), static function (GuestRequest $request) use ($names, $viewer): array {
            $taker = $request->getTakenBy();

            return [
                'id' => $request->getId()->toRfc4122(),
                'table' => $request->getTableKey(),
                'seat' => $request->getSeat(),
                'kind' => $request->getKind()->value,
                'words' => $request->getWords(),
                'openedAt' => $request->getOpenedAt()->format(\DATE_ATOM),
                'takenBy' => null === $taker ? null : ['name' => $names($taker), 'you' => $taker->getId()->equals($viewer->getId())],
                'takenAt' => $request->getTakenAt()?->format(\DATE_ATOM),
                'canTake' => null === $taker && RequestKind::Moment !== $request->getKind(),
            ];
        });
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
