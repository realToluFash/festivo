<?php

declare(strict_types=1);

namespace App\Domain\Guest\Controller;

use App\Domain\Guest\Reminder\AnswerReminders;
use App\Domain\Guest\Reminder\BeforeYouComes;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use Psl\Type;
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

    /** Before you come by SMS and WhatsApp as well; refused 409 `event_state_invalid` while the event is a draft. */
    #[Route('/api/events/{eventId}/automatic-messages/before-you-come/texts', name: 'automatic_messages_before_you_come_texts', methods: ['PUT'])]
    #[InEvent(Permission::MessagesManage)]
    public function switchBeforeYouComeTexts(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->beforeYouComes->switchTexts($event, $this->on($request), $this->user());

        return $this->card($event);
    }

    private function card(Event $event): JsonResponse
    {
        $card = $this->answerReminders->card($event);

        return new JsonResponse([...$card, 'rows' => [...Type\vec(Type\mixed())->coerce($card['rows']), $this->beforeYouComes->row($event)]]);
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
