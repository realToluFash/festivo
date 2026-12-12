<?php

declare(strict_types=1);

namespace App\Domain\Guest\Controller;

use App\Domain\Guest\Reminder\AnswerReminders;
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

/** The Messages page's Automatic messages card (sc-3974): its Reminders to answer row and that row's switch. */
final readonly class AutomaticMessagesController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private AnswerReminders $answerReminders,
    ) {
    }

    #[Route('/api/events/{eventId}/automatic-messages', name: 'automatic_messages', methods: ['GET'])]
    #[InEvent(Permission::MessagesRead)]
    public function show(string $eventId): JsonResponse
    {
        return new JsonResponse($this->answerReminders->card($this->event($eventId)));
    }

    /** Refused 409 `event_state_invalid` while the event is a draft or the row is unavailable. */
    #[Route('/api/events/{eventId}/automatic-messages/reminders', name: 'automatic_messages_reminders', methods: ['PUT'])]
    #[InEvent(Permission::MessagesManage)]
    public function switch(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $body = Input::body($request, Type\shape(['on' => Type\bool()]));
        $this->answerReminders->switch($event, $body['on'], $this->user());

        return new JsonResponse($this->answerReminders->card($event));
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
