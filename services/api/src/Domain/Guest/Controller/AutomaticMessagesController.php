<?php

declare(strict_types=1);

namespace App\Domain\Guest\Controller;

use App\Domain\Guest\Reminder\AnswerReminders;
use App\Domain\Guest\Reminder\AutomaticCredits;
use App\Domain\Guest\Reminder\BeforeYouComes;
use App\Entity\CreditsWarning;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\CreditsWarningRepository;
use App\Repository\EventRepository;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** The Messages page's Automatic messages card: its Reminders to answer row (sc-3974), its Before you come row (sc-4329), and their switches. */
final readonly class AutomaticMessagesController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private AnswerReminders $answerReminders,
        private BeforeYouComes $beforeYouComes,
        private AutomaticCredits $automaticCredits,
        private CreditsWarningRepository $creditsWarningRepository,
    ) {
    }

    #[Route('/api/events/{eventId}/automatic-messages', name: 'automatic_messages', methods: ['GET'])]
    #[InEvent(Permission::MessagesRead)]
    public function show(string $eventId): JsonResponse
    {
        return $this->card($this->event($eventId));
    }

    /** Refused 409 `event_state_invalid` while the event is a draft or the row is unavailable. */
    #[Route('/api/events/{eventId}/automatic-messages/reminders', name: 'automatic_messages_reminders', methods: ['PUT'])]
    #[InEvent(Permission::MessagesManage)]
    public function switch(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->answerReminders->switch($event, $this->on($request), $this->user());

        return $this->card($event);
    }

    /** Refused 409 `event_state_invalid` while the event is a draft. */
    #[Route('/api/events/{eventId}/automatic-messages/before-you-come', name: 'automatic_messages_before_you_come', methods: ['PUT'])]
    #[InEvent(Permission::MessagesManage)]
    public function switchBeforeYouCome(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->beforeYouComes->switch($event, $this->on($request), $this->user());

        return $this->card($event);
    }

    /** Reminders to answer by SMS as well (sc-163997); refused 409 `event_state_invalid` while the event is a draft. */
    #[Route('/api/events/{eventId}/automatic-messages/reminders/texts', name: 'automatic_messages_reminders_texts', methods: ['PUT'])]
    #[InEvent(Permission::MessagesManage)]
    public function switchTexts(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->answerReminders->switchTexts($event, $this->on($request), $this->user());

        return $this->card($event);
    }

    /** Reminders to answer by WhatsApp as well (sc-181859); refused 409 `event_state_invalid` while the event is a draft. */
    #[Route('/api/events/{eventId}/automatic-messages/reminders/whatsapp', name: 'automatic_messages_reminders_whatsapp', methods: ['PUT'])]
    #[InEvent(Permission::MessagesManage)]
    public function switchWhatsApp(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->answerReminders->switchWhatsApp($event, $this->on($request), $this->user());

        return $this->card($event);
    }

    /** Before you come by SMS and WhatsApp as well; refused 409 `event_state_invalid` while the event is a draft. */
    #[Route('/api/events/{eventId}/automatic-messages/before-you-come/texts', name: 'automatic_messages_before_you_come_texts', methods: ['PUT'])]
    #[InEvent(Permission::MessagesManage)]
    public function switchBeforeYouComeTexts(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->beforeYouComes->switchTexts($event, $this->on($request), $this->user());

        return $this->card($event);
    }

    /** Each row's second switch with what it will spend by SMS and WhatsApp as things stand (sc-5937), or would add switched on (sc-163997), as `textsCredits`; null for none to show. Reminders to answer's `whatsAppCredits` is the same for its WhatsApp switch (sc-181859): 0 for none to show. `creditsWarnings` are the sends warned about, in send order, for the banners and the row marks (sc-163882): `credits` is that one send's. */
    private function card(Event $event): JsonResponse
    {
        $card = $this->answerReminders->card($event);
        $reminders = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($card['rows']);
        $credits = $this->automaticCredits->reminderTexts($event);
        $whatsAppCredits = $this->automaticCredits->reminderWhatsApp($event);

        return new JsonResponse([...$card, 'rows' => [
            ...Vec\map($reminders, static fn (array $row): array => [...$row, 'textsCredits' => $credits, 'whatsAppCredits' => $whatsAppCredits]),
            [...$this->beforeYouComes->row($event), 'textsCredits' => $this->automaticCredits->beforeYouCome($event)],
        ], 'creditsWarnings' => Vec\map($this->creditsWarningRepository->findStandingOn($event), static fn (CreditsWarning $warning): array => [
            'id' => $warning->getId()->toRfc4122(),
            'message' => $warning->getAutomaticMessage(),
            'sendsAt' => $warning->getSendsAt()->format(\DATE_ATOM),
            'timeZone' => $event->getTimeZone(),
            'credits' => $warning->getCredits(),
        ])]);
    }

    private function on(Request $request): bool
    {
        return Input::body($request, Type\shape(['on' => Type\bool()]))['on'];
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
