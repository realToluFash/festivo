<?php

declare(strict_types=1);

namespace App\Domain\Staff\Controller;

use App\Domain\Staff\Erasure\StaffingWrite;
use App\Domain\Staff\Http\SealedRates;
use App\Domain\Staff\Http\StaffSerialiser;
use App\Domain\Staff\Link\Text\StaffLinkTexts;
use App\Entity\Event;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\InThisEvent;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Repository\EventRepository;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** Text the link and Text links to {n} (sc-77904), each behind sc-3931's check. `until` is the time of day a waiting text goes, their time, as "HH:mm". */
final readonly class StaffLinkTextController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private StaffLinkTexts $staffLinkTexts,
        private StaffSerialiser $staffSerialiser,
    ) {
    }

    /** The check for everyone Text links to {n} covers: `people` is its {n}. */
    #[Route('/api/events/{eventId}/staff/link-texts/check', name: 'staff_link_texts_check', methods: ['POST'])]
    #[StaffingWrite]
    #[InEvent(Permission::StaffManage)]
    public function checkOwed(string $eventId): JsonResponse
    {
        return new JsonResponse($this->staffLinkTexts->check($this->event($eventId), null)->toArray());
    }

    /** The result counts each person in one line only: `sending`, `held` or `waits`, then those passed by with no mobile number or with texts stopped. */
    #[Route('/api/events/{eventId}/staff/link-texts', name: 'staff_link_texts_send', methods: ['POST'])]
    #[StaffingWrite]
    #[InEvent(Permission::StaffManage)]
    public function textOwed(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $result = $this->staffLinkTexts->textOwed($event, $this->user(), SealedRates::in($request), SealedRates::unpricedOnly($request));

        return new JsonResponse(['result' => $result->toArray(), ...$this->staffSerialiser->list($event)]);
    }

    /** Refused 409 `conflict` when Text the link would not show for them. */
    #[Route('/api/events/{eventId}/staff/{staffId}/link/text/check', name: 'staff_link_text_check', methods: ['POST'])]
    #[StaffingWrite]
    #[InEvent(Permission::StaffManage)]
    public function checkOne(#[InThisEvent('staffId')] StaffMember $entry): JsonResponse
    {
        return new JsonResponse($this->staffLinkTexts->check($entry->getEvent(), $entry)->toArray());
    }

    /** Refused 409 `conflict` with no mobile number, texts stopped or a text of theirs sending or waiting, and 409 `event_concluded` once their link no longer opens. */
    #[Route('/api/events/{eventId}/staff/{staffId}/link/text', name: 'staff_link_text_send', methods: ['POST'])]
    #[StaffingWrite]
    #[InEvent(Permission::StaffManage)]
    public function textOne(Request $request, #[InThisEvent('staffId')] StaffMember $entry): JsonResponse
    {
        $result = $this->staffLinkTexts->textOne($entry, $this->user(), SealedRates::in($request));

        return new JsonResponse(['result' => $result->toArray(), 'staff' => $this->staffSerialiser->entry($entry)]);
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
