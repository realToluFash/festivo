<?php

declare(strict_types=1);

namespace App\Domain\Staff\Controller;

use App\Domain\Staff\Briefing\Briefings;
use App\Domain\Staff\Briefing\BriefingTexts;
use App\Domain\Staff\Briefing\HouseRulesEditor;
use App\Domain\Staff\Erasure\StaffingWrite;
use App\Domain\Staff\Http\SealedRates;
use App\Domain\Staff\Http\StaffSerialiser;
use App\Domain\Staff\Link\MyNight;
use App\Domain\Staff\Link\StaffLinks;
use App\Domain\Staff\Link\Text\Model\StaffTextResult;
use App\Entity\Event;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\InThisEvent;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** The briefing on the event's Staff page (sc-3917): house rules, Preview as, each person's link copied and marked as sent by hand, and the briefing texted (sc-95657): `scope` is `unsent` for Send the briefing to {n} or `changed` for Send to {n} changed. Every send and check is refused 409 `event_concluded` once the event is Finished. `until` is the time of day a waiting text goes, their time, as "HH:mm". */
final readonly class BriefingController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private Briefings $briefings,
        private BriefingTexts $briefingTexts,
        private HouseRulesEditor $houseRulesEditor,
        private StaffSerialiser $staffSerialiser,
        private StaffLinks $staffLinks,
        private MyNight $myNight,
    ) {
    }

    /** Answers the link with its plain token once, as the Link column's copy does; refused 409 `conflict` with no mobile number. */
    #[Route('/api/events/{eventId}/staff/{staffId}/briefing/link', name: 'staff_briefing_copy', methods: ['POST'])]
    #[StaffingWrite]
    #[InEvent(Permission::StaffManage)]
    public function copy(#[InThisEvent('staffId')] StaffMember $entry): JsonResponse
    {
        $url = $this->briefings->copy($entry, $this->user());

        return new JsonResponse(['url' => $url, 'staff' => $this->staffSerialiser->entry($entry)]);
    }

    /** Refused 409 `conflict` before a copy from the briefing. */
    #[Route('/api/events/{eventId}/staff/{staffId}/briefing/sent', name: 'staff_briefing_mark_sent', methods: ['POST'])]
    #[StaffingWrite]
    #[InEvent(Permission::StaffManage)]
    public function markSent(#[InThisEvent('staffId')] StaffMember $entry): JsonResponse
    {
        $this->briefings->markSent($entry, $this->user());

        return new JsonResponse(['staff' => $this->staffSerialiser->entry($entry)]);
    }

    /** sc-3931's check before a briefing send: `people` is its {n}. */
    #[Route('/api/events/{eventId}/briefing/texts/check', name: 'staff_briefing_texts_check', methods: ['POST'])]
    #[StaffingWrite]
    #[InEvent(Permission::StaffManage)]
    public function checkTexts(Request $request, string $eventId): JsonResponse
    {
        return new JsonResponse($this->briefingTexts->check($this->event($eventId), self::scope($request))->toArray());
    }

    /** The result counts each person in one line only, and names those held for credits, each with their own Copy link. */
    #[Route('/api/events/{eventId}/briefing/texts', name: 'staff_briefing_texts_send', methods: ['POST'])]
    #[StaffingWrite]
    #[InEvent(Permission::StaffManage)]
    public function sendTexts(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);

        return new JsonResponse([...$this->sent($this->briefingTexts->send($event, self::scope($request), $this->user(), SealedRates::in($request), SealedRates::unpricedOnly($request))), ...$this->staffSerialiser->list($event)]);
    }

    /** Send again's check; refused 409 `conflict` where Send again would not show on their row. */
    #[Route('/api/events/{eventId}/staff/{staffId}/briefing/text/check', name: 'staff_briefing_text_check', methods: ['POST'])]
    #[StaffingWrite]
    #[InEvent(Permission::StaffManage)]
    public function checkAgain(#[InThisEvent('staffId')] StaffMember $entry): JsonResponse
    {
        return new JsonResponse($this->briefingTexts->check($entry->getEvent(), $entry)->toArray());
    }

    /** Send again; refused 409 `conflict` where it would not show on their row. */
    #[Route('/api/events/{eventId}/staff/{staffId}/briefing/text', name: 'staff_briefing_text_send', methods: ['POST'])]
    #[StaffingWrite]
    #[InEvent(Permission::StaffManage)]
    public function sendAgain(Request $request, #[InThisEvent('staffId')] StaffMember $entry): JsonResponse
    {
        $sent = $this->sent($this->briefingTexts->send($entry->getEvent(), $entry, $this->user(), SealedRates::in($request), SealedRates::unpricedOnly($request)));

        return new JsonResponse([...$sent, 'staff' => $this->staffSerialiser->entry($entry)]);
    }

    /** Refused `validation_failed` on `rules` past 2,000 code points. */
    #[Route('/api/events/{eventId}/briefing/rules', name: 'staff_briefing_rules', methods: ['PUT'])]
    #[InEvent(Permission::StaffManage)]
    public function rules(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $body = Input::body($request, Type\shape(['rules' => Type\string()]));
        $this->houseRulesEditor->save($event, $body['rules'], $this->user());

        return new JsonResponse(['rules' => $event->getStaffRules()]);
    }

    /** The person's shift page as they would see it, recording nothing: no read and no link open. */
    #[Route('/api/events/{eventId}/staff/{staffId}/preview', name: 'staff_briefing_preview', methods: ['GET'])]
    #[InEvent(Permission::StaffRead)]
    public function preview(#[InThisEvent('staffId')] StaffMember $entry): JsonResponse
    {
        $until = $this->staffLinks->window($entry)->until ?? $entry->getEvent()->getEndsAt();

        return new JsonResponse($this->myNight->of($entry, $until));
    }

    /** @return BriefingTexts::UNSENT|BriefingTexts::CHANGED */
    private static function scope(Request $request): string
    {
        return Input::body($request, Type\shape(['scope' => Type\union(Type\literal_scalar(BriefingTexts::UNSENT), Type\literal_scalar(BriefingTexts::CHANGED))], true))['scope'];
    }

    /**
     * @param array{result: StaffTextResult, held: list<StaffMember>} $sent
     *
     * @return array{result: array<string, mixed>, heldPeople: list<array{id: string, fullName: string}>}
     */
    private function sent(array $sent): array
    {
        return [
            'result' => $sent['result']->toArray(),
            'heldPeople' => Vec\map($sent['held'], static fn (StaffMember $entry): array => ['id' => $entry->getId()->toRfc4122(), 'fullName' => $entry->getFullName()]),
        ];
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
