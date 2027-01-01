<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Controller;

use App\Domain\Billing\Meter\CheckedRateSealer;
use App\Domain\Messaging\Conversations\ConversationEditor;
use App\Domain\Messaging\Conversations\ConversationList;
use App\Domain\Messaging\Conversations\ConversationReader;
use App\Domain\Messaging\GuestMessages\GuestMessageChannels;
use App\Domain\Messaging\GuestMessages\GuestMessageCheckSerialiser;
use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Domain\Messaging\GuestMessages\GuestMessagesChanged;
use App\Domain\Messaging\GuestMessages\GuestMessageSender;
use App\Domain\Messaging\GuestMessages\GuestPageWriting;
use App\Domain\Messaging\GuestMessages\GuestReach;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Entity\InboundMessage;
use App\Entity\User;
use App\Enum\DeliveryNotSentReason;
use App\Enum\ErrorCode;
use App\Enum\GuestChannel;
use App\Enum\GuestMessageKind;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Locale\FormerMember;
use App\Locale\GuestLanguage;
use App\Repository\EventRepository;
use App\Repository\GuestRepository;
use DateTimeInterface;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** Messages as conversations (sc-3976), each keyed `guest:{id}`, `sender:{first message id}` or `message:{id}`; addresses only with guests.manage. */
final readonly class ConversationsController
{
    private const string KEY = '(guest|sender|message):[0-9a-f-]{36}';

    public function __construct(
        private ConversationList $conversationList,
        private ConversationReader $conversationReader,
        private ConversationEditor $conversationEditor,
        private GuestPageWriting $guestPageWriting,
        private GuestMessageSender $guestMessageSender,
        private GuestMessageNotice $guestMessageNotice,
        private GuestReach $guestReach,
        private GuestSuppressions $guestSuppressions,
        private GuestMessageCheckSerialiser $guestMessageCheckSerialiser,
        private GuestMessageChannels $guestMessageChannels,
        private GuestMessagesChanged $guestMessagesChanged,
        private CheckedRateSealer $checkedRateSealer,
        private EventRepository $eventRepository,
        private GuestRepository $guestRepository,
        private EntityManagerInterface $entityManager,
        private MembershipDirectoryInterface $membershipDirectory,
        private Security $security,
        private FormerMember $formerMember,
    ) {
    }

    #[Route('/api/events/{eventId}/conversations', name: 'conversations_list', methods: ['GET'])]
    #[InEvent(Permission::MessagesRead)]
    public function list(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);

        return new JsonResponse($this->conversationList->of($event, $this->holds($event, Permission::GuestsManage)));
    }

    #[Route('/api/events/{eventId}/conversations/counts', name: 'conversations_counts', methods: ['GET'])]
    #[InEvent(Permission::MessagesRead)]
    public function counts(string $eventId): JsonResponse
    {
        return new JsonResponse($this->conversationList->counts($this->event($eventId)));
    }

    #[Route('/api/events/{eventId}/conversations/guest:{guestId}', name: 'conversations_guest', methods: ['GET'], requirements: ['guestId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesRead)]
    public function guest(string $eventId, string $guestId): JsonResponse
    {
        $event = $this->event($eventId);

        return new JsonResponse($this->conversationReader->guest($event, $this->guestOn($event, $guestId), $this->holds($event, Permission::GuestsManage), $this->user()));
    }

    #[Route('/api/events/{eventId}/conversations/sender:{senderId}', name: 'conversations_sender', methods: ['GET'], requirements: ['senderId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesRead)]
    public function sender(string $eventId, string $senderId): JsonResponse
    {
        $event = $this->event($eventId);

        return new JsonResponse($this->conversationReader->sender($event, $this->senderOn($event, $senderId), $this->holds($event, Permission::GuestsManage)));
    }

    #[Route('/api/events/{eventId}/conversations/guest:{guestId}/page-writing', name: 'conversation_page_writing_set', methods: ['PUT'], requirements: ['guestId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function setGuestWriting(Request $request, string $eventId, string $guestId): JsonResponse
    {
        $guest = $this->guestOn($this->event($eventId), $guestId);
        $stopped = Input::body($request, Type\shape(['stopped' => Type\bool()]))['stopped'];
        $user = $this->user();
        $this->guestPageWriting->setForGuest($guest, $user, $stopped);

        return new JsonResponse(['stop' => GuestPageWriting::stopOf($guest, $user, $this->formerMember)]);
    }

    #[Route('/api/events/{eventId}/conversations/{key}/done', name: 'conversations_done', methods: ['PUT'], requirements: ['key' => self::KEY])]
    #[InEvent(Permission::MessagesManage)]
    public function done(string $eventId, string $key): Response
    {
        $this->conversationEditor->markDone($this->event($eventId), $key, $this->user());

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    #[Route('/api/events/{eventId}/conversations/{key}/done', name: 'conversations_waiting', methods: ['DELETE'], requirements: ['key' => self::KEY])]
    #[InEvent(Permission::MessagesManage)]
    public function waiting(string $eventId, string $key): Response
    {
        $this->conversationEditor->markWaiting($this->event($eventId), $key);

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    #[Route('/api/events/{eventId}/conversations/sender:{senderId}/guest', name: 'conversations_choose_guest', methods: ['PUT'], requirements: ['senderId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function choose(Request $request, string $eventId, string $senderId): Response
    {
        $event = $this->event($eventId);
        $body = Input::body($request, Type\shape(['guestId' => Type\string()]));
        $this->conversationEditor->match($event, $senderId, $this->guestOn($event, $body['guestId']), $this->user());

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    #[Route('/api/events/{eventId}/conversations/guest:{guestId}/senders/{senderId}', name: 'conversations_change_guest', methods: ['PUT'], requirements: ['guestId' => '[0-9a-f-]{36}', 'senderId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function change(Request $request, string $eventId, string $guestId, string $senderId): Response
    {
        $event = $this->event($eventId);
        $body = Input::body($request, Type\shape(['guestId' => Type\string()]));
        $this->conversationEditor->change($event, $this->guestOn($event, $guestId), $senderId, $this->guestOn($event, $body['guestId']), $this->user());

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    /** What Send would do with the notice: on `channels` when the host chose others after a refusal, else on the conversation's own. 409 on an event that can't send. */
    #[Route('/api/events/{eventId}/conversations/guest:{guestId}/answer/check', name: 'conversations_answer_check', methods: ['POST'], requirements: ['guestId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function check(Request $request, string $eventId, string $guestId): JsonResponse
    {
        $event = $this->event($eventId);
        $guest = $this->guestOn($event, $guestId);
        $body = Input::body($request, Type\shape(['channels' => Type\optional(Type\nullable(Type\vec(Type\string())))], true));
        $own = $this->conversationReader->noticeChannels($event, $guest);
        $channels = null === ($body['channels'] ?? null) ? $own : $this->guestMessageChannels->read($body['channels']);
        $plan = $this->guestMessageSender->check($event, GuestMessage::CHOSEN, [$guestId], channels: $channels, kind: GuestMessageKind::Answer);

        $text = $plan->texts()[0] ?? null;
        $preview = null !== $text && $text->isQueued()
            ? $this->guestMessageNotice->smsPreview($event, $guest, GuestLanguage::forMessage($guest), number: $text->address)
            : null;
        $smsStopAt = DeliveryNotSentReason::OptedOut === $text?->notSent && null !== $text->address
            ? $this->guestSuppressions->textedStopAt($event->getOrganisation()->getId(), $text->address)
            : null;

        return new JsonResponse([
            ...$this->guestMessageCheckSerialiser->of($event, $plan, GuestMessageKind::Answer),
            'channels' => Vec\map($channels, static fn (GuestChannel $channel): string => $channel->value),
            'ownChannels' => Vec\map($own, static fn (GuestChannel $channel): string => $channel->value),
            'smsNotice' => null === $preview ? null : ['parts' => $preview->count->parts, 'unicode' => $preview->count->unicode],
            'smsStopAt' => $smsStopAt?->format(DateTimeInterface::ATOM),
            'whatsAppSessionOpen' => Iter\contains($channels, GuestChannel::WhatsApp) && $this->guestReach->answerSessionOpen($event, $guest),
        ]);
    }

    /** Reply: the answer goes on the guest's page at once, and Soirely's notice on the channel. 409 on an event that can't send, with nothing on the page and no notice. */
    #[Route('/api/events/{eventId}/conversations/guest:{guestId}/answer', name: 'conversations_answer', methods: ['POST'], requirements: ['guestId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function answer(Request $request, string $eventId, string $guestId): JsonResponse
    {
        $key = $request->headers->get('Idempotency-Key');
        $key = null === $key ? null : Str\trim($key);

        if ('' === $key || (null !== $key && Str\length($key) > GuestMessage::IDEMPOTENCY_KEY_MAXIMUM)) {
            throw new ApiException(ErrorCode::IdempotencyKeyRequired, 'guest_message.idempotency_key_invalid');
        }

        $event = $this->event($eventId);
        $guest = $this->guestOn($event, $guestId);
        $body = Input::body($request, Type\shape([
            'message' => Type\string(),
            'channels' => Type\optional(Type\nullable(Type\vec(Type\string()))),
            'rates' => Type\optional(Type\nullable(Type\string())),
            'whatsAppSessionOpen' => Type\optional(Type\bool()),
        ]));
        $channels = null === ($body['channels'] ?? null) ? $this->conversationReader->noticeChannels($event, $guest) : $this->guestMessageChannels->read($body['channels']);
        $sent = $this->guestMessageSender->send($event, $this->user(), GuestMessage::CHOSEN, [$guestId], null, $body['message'], channels: $channels, idempotencyKey: $key, kind: GuestMessageKind::Answer, rates: $this->checkedRateSealer->open($event->getId(), $body['rates'] ?? null), expectsWhatsAppSession: $body['whatsAppSessionOpen'] ?? false);
        $this->guestMessagesChanged->onEvent($eventId);

        return new JsonResponse([
            'id' => $sent->id->toRfc4122(),
            'queued' => (object) $sent->queued,
            'notSent' => (object) $sent->notSent,
            'held' => $sent->held,
        ], Response::HTTP_ACCEPTED);
    }

    private function holds(Event $event, Permission $permission): bool
    {
        return $this->membershipDirectory->grantsOnEvent($this->user(), $event->getOrganisation()->getId(), $event->getId())?->holds($permission) ?? false;
    }

    private function guestOn(Event $event, string $guestId): Guest
    {
        return (Uuid::isValid($guestId) ? $this->guestRepository->findOneInEvent($event->getId(), Uuid::fromString($guestId)) : null) ?? throw ApiException::notFound('access.not_found');
    }

    private function senderOn(Event $event, string $senderId): InboundMessage
    {
        return $this->entityManager->getRepository(InboundMessage::class)->findOneBy(['event' => $event, 'id' => $senderId, 'guest' => null]) ?? throw ApiException::notFound('access.not_found');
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
