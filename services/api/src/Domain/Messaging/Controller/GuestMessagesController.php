<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Controller;

use App\Domain\Billing\Meter\CheckedRateSealer;
use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\Audience\GuestConditions;
use App\Domain\Messaging\ChangeNotices\ChangeLine;
use App\Domain\Messaging\ChangeNotices\ChangeNotices;
use App\Domain\Messaging\Credits\WaitingForCredits;
use App\Domain\Messaging\GuestMessages\GuestMessageAttempts;
use App\Domain\Messaging\GuestMessages\GuestMessageChannels;
use App\Domain\Messaging\GuestMessages\GuestMessageCheckSerialiser;
use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Domain\Messaging\GuestMessages\GuestMessagesChanged;
use App\Domain\Messaging\GuestMessages\GuestMessageSender;
use App\Domain\Messaging\GuestMessages\GuestMessageSent;
use App\Domain\Messaging\GuestMessages\GuestMessageSerialiser;
use App\Domain\Messaging\GuestMessages\GuestMessageTolds;
use App\Domain\Messaging\GuestMessages\GuestReach;
use App\Domain\Messaging\GuestMessages\NotReached;
use App\Domain\Messaging\GuestMessages\ScheduledGuestMessages;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\Interfaces\AutomaticSendsInterface;
use App\Domain\Messaging\Interfaces\BeforeYouComeNoticeInterface;
use App\Domain\Messaging\Model\PlannedDelivery;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\GuestChannel;
use App\Enum\GuestMessageKind;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Locale\GuestLanguage;
use App\Realtime\SubscriberTokenIssuer;
use App\Repository\EventRepository;
use App\Repository\GuestMessageRepository;
use App\Repository\GuestRepository;
use Collator;
use DateTimeImmutable;
use DateTimeZone;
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

/** An event's messages to its guests (sc-3942): All messages with the automatic sends, one message's deliveries, the check before Send, and Send. */
final readonly class GuestMessagesController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private GuestMessageRepository $guestMessageRepository,
        private GuestMessageSender $guestMessageSender,
        private GuestMessageSerialiser $guestMessageSerialiser,
        private MembershipDirectoryInterface $membershipDirectory,
        private GuestReach $guestReach,
        private GuestMessagesChanged $guestMessagesChanged,
        private SubscriberTokenIssuer $subscriberTokenIssuer,
        private GuestConditions $guestConditions,
        private GuestRepository $guestRepository,
        private GuestMessageNotice $guestMessageNotice,
        private GuestMessageChannels $guestMessageChannels,
        private BeforeYouComeNoticeInterface $beforeYouComeNotice,
        private AutomaticSendsInterface $automaticSends,
        private ScheduledGuestMessages $scheduledGuestMessages,
        private WaitingForCredits $waitingForCredits,
        private CheckedRateSealer $checkedRateSealer,
        private GuestMessageTolds $guestMessageTolds,
        private NotReached $notReached,
        private ChangeNotices $changeNotices,
        private EntityManagerInterface $entityManager,
        private GuestMessageCheckSerialiser $guestMessageCheckSerialiser,
        private GuestMessageAttempts $guestMessageAttempts,
    ) {
    }

    /** The host's messages, and beside them each day's automatic send with anyone in its audience (sc-3974). */
    #[Route('/api/events/{eventId}/messages', name: 'guest_messages_list', methods: ['GET'])]
    #[InEvent(Permission::MessagesRead)]
    public function list(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);

        return new JsonResponse([
            'messages' => $this->guestMessageSerialiser->list($this->guestMessageRepository->findOn($event), $this->user()),
            'automatic' => $this->automaticSends->list($event),
        ]);
    }

    /** Waiting for credits (sc-3932): each text and WhatsApp message held, in the order held, with no address, cost or time. */
    #[Route('/api/events/{eventId}/messages/waiting', name: 'guest_messages_waiting', methods: ['GET'])]
    #[InEvent(Permission::MessagesRead)]
    public function waiting(string $eventId): JsonResponse
    {
        return new JsonResponse(['held' => $this->waitingForCredits->on($this->event($eventId))]);
    }

    /** A day's Reminders to answer opened (sc-3974), or Before you come (sc-4329): every guest in its audience, by name, with their delivery; the addresses only for those who manage guests. */
    #[Route('/api/events/{eventId}/messages/automatic/reminders/{day}', name: 'guest_messages_automatic', methods: ['GET'], requirements: ['day' => '\d{4}-\d{2}-\d{2}'])]
    #[Route('/api/events/{eventId}/messages/automatic/{day}', name: 'guest_messages_automatic_before_you_come', methods: ['GET'], requirements: ['day' => BeforeYouComeNoticeInterface::ID])]
    #[InEvent(Permission::MessagesRead)]
    public function automatic(string $eventId, string $day): JsonResponse
    {
        $event = $this->event($eventId);

        $send = $this->automaticSends->details($event, $day, $this->managesGuests($event)) ?? throw ApiException::notFound('access.not_found');
        if (BeforeYouComeNoticeInterface::ID === $day) {
            $send['textable'] = $this->holds($event, Permission::MessagesManage) ? $this->notReached->textable($event) : [];
        }

        return new JsonResponse(['send' => $send]);
    }

    #[Route('/api/events/{eventId}/messages/{messageId}', name: 'guest_messages_show', methods: ['GET'], requirements: ['messageId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesRead)]
    public function show(string $eventId, string $messageId): JsonResponse
    {
        $event = $this->event($eventId);
        $message = $this->guestMessageRepository->findOneOn($event, $messageId) ?? throw ApiException::notFound('access.not_found');

        return new JsonResponse(['message' => $this->detailsOf($event, $message)]);
    }

    /** @return array<string, mixed> */
    private function detailsOf(Event $event, GuestMessage $message): array
    {
        return [
            ...$this->guestMessageSerialiser->details($message, $this->managesGuests($event)),
            'textable' => $this->holds($event, Permission::MessagesManage) ? $this->notReached->textable($message) : [],
            'whatsAppable' => $this->tellsOnWhatsApp($event) ? $this->notReached->whatsAppable($message) : [],
            'textsStopped' => $this->managesGuests($event) ? $this->notReached->textsStopped($message) : [],
        ];
    }

    /** Tell on WhatsApp (sc-115363) hands out the guest's number, so guests.manage, and ends in a mark, so messages.manage. */
    private function tellsOnWhatsApp(Event $event): bool
    {
        return $this->managesGuests($event) && $this->holds($event, Permission::MessagesManage);
    }

    /** @return array<string, mixed> */
    private function asRead(Event $event, ?GuestMessage $message): array
    {
        if (null === $message) {
            return [];
        }
        $this->entityManager->refresh($message);

        return ['message' => $this->detailsOf($event, $message)];
    }

    /** Tell on WhatsApp (sc-115363): each guest it is offered to, with their number and the text Try SMS instead would send them, for the host's own WhatsApp. Soirely sends nothing, so nothing is spent, and it keeps the event's sending window, since the text carries the guest's link. */
    #[Route('/api/events/{eventId}/messages/{messageId}/whatsapp', name: 'guest_messages_tell_whatsapp', methods: ['GET'], requirements: ['messageId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function tellWhatsApp(string $eventId, string $messageId): JsonResponse
    {
        [$event, $message] = $this->eventAndMessage($eventId, $messageId);

        if (!$this->managesGuests($event)) {
            throw ApiException::permissionRequired(Permission::GuestsManage);
        }
        $this->guestMessageSender->assertCanSend($event);

        $guests = $this->guestRepository->findManyInEvent($event->getId(), $this->notReached->whatsAppable($message));
        $texts = $this->guestMessageNotice->smsTexts($message, $guests);
        $told = [];
        foreach ($guests as $guest) {
            $text = $texts[$guest->getId()->toRfc4122()] ?? null;

            if (null !== $text) {
                $told[$guest->getId()->toRfc4122()] = ['mobile' => $guest->getMobile(), 'text' => $text];
            }
        }

        return new JsonResponse(['guests' => (object) $told]);
    }

    /** Mark as told in person (sc-3966): it records something on the message, so it needs messages.manage, and it sends nothing, so it works on an event that can't send. */
    #[Route('/api/events/{eventId}/messages/{messageId}/told/{guestId}', name: 'guest_messages_told_mark', methods: ['PUT'], requirements: ['messageId' => '[0-9a-f-]{36}', 'guestId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function markTold(string $eventId, string $messageId, string $guestId): Response
    {
        [$event, $message] = $this->eventAndMessage($eventId, $messageId);
        $this->notReached->assertInAudience($message, $guestId);
        $this->guestMessageTolds->mark($message, $this->guestOn($event, $guestId), $this->user());

        return new Response(status: Response::HTTP_NO_CONTENT);
    }

    #[Route('/api/events/{eventId}/messages/{messageId}/told/{guestId}', name: 'guest_messages_told_undo', methods: ['DELETE'], requirements: ['messageId' => '[0-9a-f-]{36}', 'guestId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function undoTold(string $eventId, string $messageId, string $guestId): Response
    {
        [$event, $message] = $this->eventAndMessage($eventId, $messageId);
        $this->guestMessageTolds->undo($message, $this->guestOn($event, $guestId));

        return new Response(status: Response::HTTP_NO_CONTENT);
    }

    #[Route('/api/events/{eventId}/messages/before-you-come/told/{guestId}', name: 'before_you_come_told', methods: ['PUT', 'DELETE'], requirements: ['guestId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function beforeTold(Request $request, string $eventId, string $guestId): Response
    {
        $event = $this->event($eventId);
        $guest = $this->guestOn($event, $guestId);
        $this->notReached->assertInAudience($event, $guestId);

        if ($request->isMethod('DELETE')) {
            $this->guestMessageTolds->undo($event, $guest);
        } else {
            $this->guestMessageTolds->mark($event, $guest, $this->user());
        }

        return new Response(status: Response::HTTP_NO_CONTENT);
    }

    /** Choose guests (sc-3942): every guest a message can go to, A to Z, each with why email can't tell them and the language Soirely's words reach them in (sc-3960); the address only for those who manage guests, as sc-3773 rules. */
    #[Route('/api/events/{eventId}/messages/guests', name: 'guest_messages_guests', methods: ['GET'])]
    #[InEvent(Permission::MessagesManage)]
    public function guests(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $addresses = $this->managesGuests($event);
        $collator = new Collator('root');
        $deliveries = Vec\sort(
            $this->guestReach->plan($event, GuestAudienceResolver::audience($event->getId(), GuestMessage::ALL, [])),
            static fn (PlannedDelivery $one, PlannedDelivery $other): int => (int) $collator->compare($one->name, $other->name),
        );

        $languages = [];

        foreach ($this->guestRepository->findOnList($event) as $listed) {
            $languages[$listed->getId()->toRfc4122()] = GuestLanguage::forMessage($listed);
        }

        return new JsonResponse(['guests' => Vec\map($deliveries, static function (PlannedDelivery $delivery) use ($addresses, $languages): array {
            $id = $delivery->recipientId->toRfc4122();
            $guest = [
                'id' => $id,
                'name' => $delivery->name,
                'flag' => $delivery->notSent?->value,
                'language' => $languages[$id] ?? null,
            ];

            return $addresses ? [...$guest, 'email' => $delivery->address] : $guest;
        })]);
    }

    /** As one guest will see it (sc-3960): who they are greeted as, the language Soirely's words reach them in and why, and the notice each channel sends them. Their page fills the message in with packages/domain's messageTokens. */
    #[Route('/api/events/{eventId}/messages/preview/{guestId}', name: 'guest_messages_preview', methods: ['GET'], requirements: ['guestId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function preview(Request $request, string $eventId, string $guestId): JsonResponse
    {
        $event = $this->event($eventId);
        $guest = $this->guestRepository->findOneInEvent($event->getId(), Uuid::fromString($guestId));

        if (null === $guest || null !== $guest->getHost()) {
            throw ApiException::notFound('access.not_found');
        }

        $language = GuestLanguage::forMessage($guest);
        $invitation = GuestMessageKind::Invitation->value === $request->query->get('kind');
        $email = $invitation ? $this->guestMessageNotice->invitationPreview($event, $guest, $language) : $this->guestMessageNotice->notice($event, $guest, $guest->getFullName() ?? '', $language, preview: true);
        $sms = $this->guestMessageNotice->smsPreview($event, $guest, $language, $invitation ? GuestMessageKind::Invitation : GuestMessageKind::Message);
        $whatsApp = match (true) {
            null === WhatsAppConsents::number($guest) => null,
            $invitation => $this->guestMessageSender->invitationWhatsAppReaches($event, $guest) ? $this->guestMessageNotice->invitationWhatsApp($event, $guest, $language, preview: true) : null,
            default => $this->guestMessageNotice->whatsApp($event, $guest, $language, preview: true),
        };

        return new JsonResponse([
            'guest' => [
                'id' => $guest->getId()->toRfc4122(),
                'name' => $guest->getFullName(),
                'greetAs' => $guest->getGreetAs(),
                'language' => $language,
                'languageFrom' => GuestLanguage::messageLanguageFrom($guest),
            ],
            'notices' => [
                ['channel' => 'email', 'subject' => $email->subject, 'text' => $email->body, ...$invitation ? ['from' => $email->senderName] : []],
                ...null === $sms ? [] : [['channel' => 'sms', 'subject' => null, 'text' => $sms->text, 'parts' => $sms->count->parts, 'unicode' => $sms->count->unicode, 'characters' => $sms->count->characters, 'firstText' => $sms->first]],
                ...null === $whatsApp ? [] : [['channel' => 'whatsapp', 'subject' => null, 'text' => $whatsApp->body, 'button' => $whatsApp->subject, ...null === $whatsApp->whatsApp?->answerLabels ? [] : ['answers' => $whatsApp->whatsApp->answerLabels]]],
            ],
        ]);
    }

    #[Route('/api/events/{eventId}/messages/subscriptions', name: 'guest_messages_subscribe', methods: ['POST'])]
    #[InEvent(Permission::MessagesRead)]
    public function subscribe(string $eventId): JsonResponse
    {
        $issued = $this->subscriberTokenIssuer->issueForEventMessages($this->event($eventId)->getId());

        return new JsonResponse([
            'token' => $issued->token,
            'expiresAt' => $issued->expiresAt->format(\DATE_ATOM),
        ]);
    }

    /** The send check's figures, from the same rule as Send (a follow-up's from its first message's recipients): everyone it goes to on their page, how many email tells, and who it can't, by name with why. */
    #[Route('/api/events/{eventId}/messages/check', name: 'guest_messages_check', methods: ['POST'])]
    #[InEvent(Permission::MessagesManage)]
    public function check(Request $request, string $eventId): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'audience' => self::audienceType(),
            'guestIds' => Type\optional(Type\vec(Type\string())),
            'conditions' => Type\optional(Type\mixed()),
            'follows' => Type\optional(Type\nullable(Type\string())),
            'channels' => Type\optional(Type\vec(Type\string())),
            'kind' => Type\optional(self::kindType()),
            'again' => Type\optional(Type\bool()),
        ]));
        $event = $this->event($eventId);
        $kind = GuestMessageKind::from($body['kind'] ?? GuestMessageKind::Message->value);
        $plan = $this->guestMessageSender->check($event, $body['audience'], $body['guestIds'] ?? [], $body['follows'] ?? null, $this->guestConditions->read($event, $body['conditions'] ?? []), $this->guestMessageChannels->read($body['channels'] ?? null), $kind, $body['again'] ?? false);

        return new JsonResponse($this->guestMessageCheckSerialiser->of($event, $plan, $kind));
    }

    /** Resend to the {n} not reached's check (sc-3966), or Send to {name} again's with one `guestId`: the send check, with how many people it is for (`of`), how many in progress or held it left out and how many it includes whose delivery was not confirmed. 409 when nobody is left to send to, or the event can't send. */
    #[Route('/api/events/{eventId}/messages/{messageId}/resend/check', name: 'guest_messages_resend_check', methods: ['POST'], requirements: ['messageId' => BeforeYouComeNoticeInterface::ID . '|[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function resendCheck(Request $request, string $eventId, string $messageId): JsonResponse
    {
        [$event, $message] = $this->recoveryMessage($eventId, $messageId);
        [$guestId, $channels] = $this->resendOf($request);
        $resendable = $this->notReached->resendable($message);
        $plan = $this->guestMessageSender->recoveryCheck($message, $this->resendTo($message, $guestId, $channels), $channels);
        $told = $plan->told();

        return new JsonResponse([
            ...$this->guestMessageCheckSerialiser->of($event, $plan, null),
            'cantBeTold' => GuestMessageCheckSerialiser::cantBeTold($plan->untoldOnResend()),
            'people' => Iter\count($told),
            'of' => Iter\count($plan->deliveries),
            'leftOutInProgress' => null === $guestId ? $resendable['inProgress'] : 0,
            'leftOutHeld' => null === $guestId ? $resendable['held'] : 0,
            'notConfirmed' => null === $guestId ? Iter\count(Vec\filter($told, static fn (string $id): bool => Iter\contains($resendable['notConfirmed'], $id))) : 0,
        ]);
    }

    /** Resend to the {n} not reached, or Send to {name} again with one `guestId` (sc-3966): the notice again on the channels picked, each delivery a new one for the meter. */
    #[Route('/api/events/{eventId}/messages/{messageId}/resend', name: 'guest_messages_resend', methods: ['POST'], requirements: ['messageId' => BeforeYouComeNoticeInterface::ID . '|[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function resend(Request $request, string $eventId, string $messageId): JsonResponse
    {
        [$event, $message] = $this->recoveryMessage($eventId, $messageId);
        [$guestId, $channels] = $this->resendOf($request);
        $rates = Input::body($request, Type\shape(['rates' => Type\optional(Type\nullable(Type\string()))], true))['rates'] ?? null;

        return $this->recovered($eventId, $this->guestMessageSender->recover($message, $this->user(), fn (): array => $this->resendTo($message, $guestId, $channels), $channels, $this->checkedRateSealer->open($event->getId(), $rates)));
    }

    /** Try SMS instead's preview (sc-3966): the text's count and credits, and whether it waits for the morning or for credits. */
    #[Route('/api/events/{eventId}/messages/{messageId}/try-sms/{guestId}/check', name: 'guest_messages_try_sms_check', methods: ['POST'], requirements: ['messageId' => BeforeYouComeNoticeInterface::ID . '|[0-9a-f-]{36}', 'guestId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function trySmsCheck(string $eventId, string $messageId, string $guestId): JsonResponse
    {
        [$event, $message] = $this->recoveryMessage($eventId, $messageId);
        $this->notReached->assertTextable($message, $guestId);
        $guest = $this->guestOn($event, $guestId);
        $sms = $message instanceof Event ? $this->beforeYouComeNotice->smsPreview($event, $guest, GuestLanguage::forMessage($guest)) : $this->guestMessageNotice->smsPreview($event, $guest, GuestLanguage::forMessage($guest), $message->getKind(), $message);

        $plan = $this->guestMessageSender->recoveryCheck($message, [$guestId], [GuestChannel::Texts]);

        return new JsonResponse([
            ...$this->guestMessageCheckSerialiser->of($event, $plan, null),
            'smsCredits' => $plan->textCredits + $plan->heldCredits,
            'sms' => null === $sms ? null : ['parts' => $sms->count->parts, 'unicode' => $sms->count->unicode, 'characters' => $sms->count->characters],
        ]);
    }

    /** Try SMS instead (sc-3966): Soirely's notice by text to one guest the message has not reached, never the message itself. */
    #[Route('/api/events/{eventId}/messages/{messageId}/try-sms/{guestId}', name: 'guest_messages_try_sms', methods: ['POST'], requirements: ['messageId' => BeforeYouComeNoticeInterface::ID . '|[0-9a-f-]{36}', 'guestId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function trySms(Request $request, string $eventId, string $messageId, string $guestId): JsonResponse
    {
        [$event, $message] = $this->recoveryMessage($eventId, $messageId);
        $rates = '' === Str\trim($request->getContent()) ? null : Input::body($request, Type\shape(['rates' => Type\optional(Type\nullable(Type\string()))], true))['rates'] ?? null;
        $textable = function () use ($message, $guestId): array {
            $this->notReached->assertTextable($message, $guestId);

            return [$guestId];
        };

        return $this->recovered($eventId, $this->guestMessageSender->recover($message, $this->user(), $textable, [GuestChannel::Texts], $this->checkedRateSealer->open($event->getId(), $rates)));
    }

    /** Send now's check (sc-3963): a Scheduled message's own audience and ticks, as they would go now. 409 once it has gone, been cancelled or was too late. */
    #[Route('/api/events/{eventId}/messages/{messageId}/check', name: 'guest_messages_check_scheduled', methods: ['POST'], requirements: ['messageId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function checkScheduled(string $eventId, string $messageId): JsonResponse
    {
        [$event, $message] = $this->eventAndMessage($eventId, $messageId);
        $this->scheduledGuestMessages->assertScheduled($event, $message);

        return new JsonResponse($this->guestMessageCheckSerialiser->of($event, $this->guestMessageSender->checkOn($event, $message), $message->getKind()));
    }

    /** 202 with how many email deliveries were queued and how many can't be told, even when none can: the message is on their pages all the same. `follows` names a message of this event whose conversation it continues. An `Idempotency-Key` the sender already sent on this event answers as that send, so a retry after a lost answer sends nothing twice. `kind: invitation` sends Soirely's invitation with the hosts' optional `note` in place of `message` (sc-3971), refused 422 with an `invitation_unreachable` violation when no ticked channel reaches anybody. */
    #[Route('/api/events/{eventId}/messages', name: 'guest_messages_send', methods: ['POST'])]
    #[InEvent(Permission::MessagesManage)]
    public function send(Request $request, string $eventId): JsonResponse
    {
        $key = $request->headers->get('Idempotency-Key');
        $key = null === $key ? null : self::attemptKey($key);

        $body = Input::body($request, Type\shape([
            'audience' => self::audienceType(),
            'guestIds' => Type\optional(Type\vec(Type\string())),
            'subject' => Type\optional(Type\nullable(Type\string())),
            'message' => Type\optional(Type\string()),
            'note' => Type\optional(Type\nullable(Type\string())),
            'kind' => Type\optional(self::kindType()),
            'again' => Type\optional(Type\bool()),
            'conditions' => Type\optional(Type\mixed()),
            'follows' => Type\optional(Type\nullable(Type\string())),
            'channels' => Type\optional(Type\vec(Type\string())),
            'goes' => Type\optional(Type\union(Type\literal_scalar(GuestMessage::NOW), Type\literal_scalar(GuestMessage::COUNTDOWN), Type\literal_scalar(GuestMessage::LATER))),
            'at' => Type\optional(Type\nullable(Type\string())),
            'without' => Type\optional(Type\vec(Type\string())),
            'pressedAt' => Type\optional(Type\nullable(Type\string())),
            'rates' => Type\optional(Type\nullable(Type\string())),
            'remindersBySms' => Type\optional(Type\bool()),
            'remindersByWhatsApp' => Type\optional(Type\bool()),
        ]));
        $event = $this->event($eventId);
        $kind = GuestMessageKind::from($body['kind'] ?? GuestMessageKind::Message->value);
        $words = GuestMessageKind::Invitation === $kind ? $body['note'] ?? '' : $body['message'] ?? '';
        $ticked = $this->guestMessageChannels->read($body['channels'] ?? null);
        $dropped = $this->guestMessageChannels->dropped($body['without'] ?? [], $ticked);
        $channels = Vec\values(Vec\filter($ticked, static fn (GuestChannel $channel): bool => !Iter\contains($dropped, $channel)));
        $sent = $this->guestMessageSender->send($event, $this->user(), $body['audience'], $body['guestIds'] ?? [], $body['subject'] ?? null, $words, $body['follows'] ?? null, $this->guestConditions->read($event, $body['conditions'] ?? []), $channels, $key, $body['goes'] ?? GuestMessage::NOW, $this->moment($body['at'] ?? null), $dropped, $kind, $body['again'] ?? false, self::instant($body['pressedAt'] ?? null), $this->checkedRateSealer->open($event->getId(), $body['rates'] ?? null), remindersBySms: $body['remindersBySms'] ?? false, remindersByWhatsApp: $body['remindersByWhatsApp'] ?? false);
        $this->guestMessagesChanged->onEvent($eventId);

        return new JsonResponse([
            'id' => $sent->id->toRfc4122(),
            'queued' => (object) $sent->queued,
            'notSent' => (object) $sent->notSent,
            'goesAt' => $sent->goesAt?->format(\DATE_ATOM),
            'sentAt' => $sent->sentAt?->format(\DATE_ATOM),
            'held' => $sent->held,
            ...$this->asRead($event, GuestMessage::COUNTDOWN === ($body['goes'] ?? GuestMessage::NOW) ? $this->guestMessageRepository->findOneOn($event, $sent->id->toRfc4122()) : null),
        ], Response::HTTP_ACCEPTED);
    }

    /** Check status (sc-203546): what became of a send whose answer was lost, by the Idempotency-Key and press it went with. `accepted` carries the message as a read gives it. `refused` means it was never accepted and no longer can be: the same key is refused from then on. `unknown` is everything else, no message found yet included, since the request may still be on its way. */
    #[Route('/api/events/{eventId}/messages/attempts', name: 'guest_messages_attempt', methods: ['POST'])]
    #[InEvent(Permission::MessagesManage)]
    public function attempt(Request $request, string $eventId): JsonResponse
    {
        $body = Input::body($request, Type\shape(['key' => Type\string(), 'pressedAt' => Type\string()]));
        $key = self::attemptKey($body['key']);
        $pressedAt = self::instant($body['pressedAt']) ?? throw new ApiException(ErrorCode::BadRequest);
        $event = $this->event($eventId);
        $message = $this->guestMessageAttempts->find($event, $this->user(), $key);

        if (null !== $message) {
            return new JsonResponse(['state' => 'accepted', ...$this->asRead($event, $message)]);
        }

        return new JsonResponse(['state' => $this->guestMessageAttempts->close($event, $this->user(), $key, $pressedAt) ? 'refused' : 'unknown']);
    }

    /** What guests have not been told (sc-4330): the banner's items, each with how many guests it goes to, and how many guests that is in all. */
    #[Route('/api/events/{eventId}/notices', name: 'change_notices_untold', methods: ['GET'])]
    #[InEvent(Permission::MessagesManage)]
    public function untold(Request $request, string $eventId): JsonResponse
    {
        $scope = Input::query($request, Type\shape([
            'kind' => Type\optional(self::noticeKind()),
            'guestId' => Type\optional(Type\string()),
            'noticeId' => Type\optional(Type\string()),
        ]));

        return new JsonResponse($this->changeNotices->untold($this->event($eventId), $request->getLocale(), $scope['kind'] ?? null, $scope['guestId'] ?? null, $scope['noticeId'] ?? null));
    }

    /** Tell {n} guests? (sc-4330). Unconfirmed, the check's figures with the banner's items, or `allTold` when there is nothing left to tell. With `confirm: true` and an `Idempotency-Key`, Send: 202 as New message's, or 200 with `allTold` when every change had been told, so nothing went again. The hosts' `note` goes on each guest's page only. */
    #[Route('/api/events/{eventId}/notices', name: 'change_notices_send', methods: ['POST'])]
    #[InEvent(Permission::MessagesManage)]
    public function notice(Request $request, string $eventId): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'kind' => Type\optional(self::noticeKind()),
            'guestId' => Type\optional(Type\string()),
            'noticeId' => Type\optional(Type\string()),
            'confirm' => Type\optional(Type\bool()),
            'note' => Type\optional(Type\nullable(Type\string())),
            'rates' => Type\optional(Type\nullable(Type\string())),
        ], true));
        $event = $this->event($eventId);
        $kind = $body['kind'] ?? null;
        $guestId = $body['guestId'] ?? null;
        $noticeId = $body['noticeId'] ?? null;

        if (true !== ($body['confirm'] ?? false)) {
            $check = $this->changeNotices->check($event, $request->getLocale(), $kind, $guestId, $noticeId);

            return new JsonResponse(null === $check ? ['allTold' => true] : [
                ...$this->guestMessageCheckSerialiser->of($event, $check['plan'], GuestMessageKind::Change),
                ...$check['preview'],
                'emailAddsAddress' => $check['emailAddsAddress'],
                'allTold' => false,
            ]);
        }

        $key = $request->headers->get('Idempotency-Key');
        $key = null === $key ? null : Str\trim($key);

        if (null === $key || '' === $key || Str\length($key) > GuestMessage::IDEMPOTENCY_KEY_MAXIMUM) {
            throw new ApiException(ErrorCode::IdempotencyKeyRequired, 'guest_message.idempotency_key_invalid');
        }

        $sent = $this->changeNotices->send($event, $this->user(), $body['note'] ?? '', $key, $this->checkedRateSealer->open($event->getId(), $body['rates'] ?? null), $kind, $guestId, $noticeId);

        if (null === $sent) {
            return new JsonResponse(['allTold' => true]);
        }

        $this->guestMessagesChanged->onEvent($eventId);

        return new JsonResponse([
            'id' => $sent->id->toRfc4122(),
            'queued' => (object) $sent->queued,
            'notSent' => (object) $sent->notSent,
            'held' => $sent->held,
            'allTold' => false,
        ], Response::HTTP_ACCEPTED);
    }

    /** @return Type\TypeInterface<string> */
    private static function noticeKind(): Type\TypeInterface
    {
        return Type\union(
            Type\literal_scalar(ChangeLine::DATE),
            Type\literal_scalar(ChangeLine::START_TIME),
            Type\literal_scalar(ChangeLine::VENUE),
            Type\literal_scalar(ChangeLine::VENUE_ADDED),
            Type\literal_scalar(ChangeLine::VENUE_GONE),
            Type\literal_scalar(ChangeLine::VENUE_ADDRESS_ADDED),
            Type\literal_scalar(ChangeLine::PAUSED),
            Type\literal_scalar(ChangeLine::RESUMED),
            Type\literal_scalar(ChangeLine::CALLED_OFF),
            Type\literal_scalar(ChangeLine::ENDED_EARLY),
            Type\literal_scalar(ChangeLine::TABLES),
            Type\literal_scalar(ChangeLine::MENU),
            Type\literal_scalar(ChangeLine::LINK),
        );
    }

    /** Dismiss (sc-4330): nothing is sent, and the banner comes back only for a later change. */
    #[Route('/api/events/{eventId}/notices/dismiss', name: 'change_notices_dismiss', methods: ['POST'])]
    #[InEvent(Permission::MessagesManage)]
    public function dismiss(string $eventId): Response
    {
        $this->changeNotices->dismiss($this->event($eventId));

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    /** The countdown is on the host's screen (sc-134137): its ten seconds end ten seconds after the first time Soirely hears so, and the message goes three seconds later for a Cancel on its way; a report again answers that same end. 409 once it has gone, and 404 once it has been cancelled. Until a page shows it, it goes twenty seconds after the press, so a page that never shows it still sends it. */
    #[Route('/api/events/{eventId}/messages/{messageId}/countdown', name: 'guest_messages_countdown_start', methods: ['POST'], requirements: ['messageId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function startCountdown(string $eventId, string $messageId): JsonResponse
    {
        [$event, $message] = $this->eventAndMessage($eventId, $messageId);
        $at = $this->scheduledGuestMessages->startCountdown($event, $message);
        $this->guestMessagesChanged->onEvent($eventId);

        return new JsonResponse(['sendsAt' => $at->format(\DATE_ATOM)]);
    }

    /** Reply with the restored Scheduled message so the card can return at the end of the hold (sc-134137). */
    #[Route('/api/events/{eventId}/messages/{messageId}/countdown', name: 'guest_messages_countdown_stop', methods: ['DELETE'], requirements: ['messageId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function stopCountdown(string $eventId, string $messageId): Response
    {
        [$event, $message] = $this->eventAndMessage($eventId, $messageId);
        $this->scheduledGuestMessages->stopCountdown($event, $message);
        $this->guestMessagesChanged->onEvent($eventId);

        return GuestMessage::LATER === $message->getGoes()
            ? new JsonResponse($this->asRead($event, $message))
            : new Response(null, Response::HTTP_NO_CONTENT);
    }

    /** Cancel… on a Scheduled message: never sent, and kept reading who cancelled it and when. 409 saying why once it has gone, been cancelled or was too late. */
    #[Route('/api/events/{eventId}/messages/{messageId}/cancel', name: 'guest_messages_cancel', methods: ['POST'], requirements: ['messageId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function cancel(string $eventId, string $messageId): Response
    {
        [$event, $message] = $this->eventAndMessage($eventId, $messageId);
        $this->scheduledGuestMessages->cancel($event, $message, $this->user());
        $this->guestMessagesChanged->onEvent($eventId);

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    /** Send now on a Scheduled message: into the ten seconds, while the event is paused too. `without` is a Send without on its check (sc-114844). */
    #[Route('/api/events/{eventId}/messages/{messageId}/send-now', name: 'guest_messages_send_now', methods: ['POST'], requirements: ['messageId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function sendNow(Request $request, string $eventId, string $messageId): JsonResponse
    {
        [$event, $message] = $this->eventAndMessage($eventId, $messageId);
        $body = '' === $request->getContent() ? [] : Input::body($request, Type\shape([
            'without' => Type\optional(Type\vec(Type\string())),
            'pressedAt' => Type\optional(Type\nullable(Type\string())),
            'rates' => Type\optional(Type\nullable(Type\string())),
        ]));
        $ticked = Vec\filter_nulls(Vec\map($message->getChannels(), GuestChannel::tryFrom(...)));
        $at = $this->scheduledGuestMessages->sendNow($event, $message, $this->guestMessageChannels->dropped($body['without'] ?? [], $ticked), self::instant($body['pressedAt'] ?? null), $this->checkedRateSealer->open($event->getId(), $body['rates'] ?? null));
        $this->guestMessagesChanged->onEvent($eventId);

        return new JsonResponse(['sendsAt' => $at->format(\DATE_ATOM), ...$this->asRead($event, $message)]);
    }

    /** Edit on a Scheduled message, until it goes. Needs If-Match with its `version` as an ETag, `"3"`: a colleague's save since is 412 with who in `changedBy`; a save after it went, was cancelled or was too late is 409 with `state`. */
    #[Route('/api/events/{eventId}/messages/{messageId}', name: 'guest_messages_edit', methods: ['PUT'], requirements: ['messageId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesManage)]
    public function edit(Request $request, string $eventId, string $messageId): Response
    {
        $body = Input::body($request, Type\shape([
            'subject' => Type\optional(Type\nullable(Type\string())),
            'message' => Type\string(),
            'at' => Type\optional(Type\nullable(Type\string())),
        ]));
        [$event, $message] = $this->eventAndMessage($eventId, $messageId);
        $this->scheduledGuestMessages->edit($event, $message, $request->headers->get('If-Match'), $body['subject'] ?? null, $body['message'], $this->moment($body['at'] ?? null), $this->user());
        $this->guestMessagesChanged->onEvent($eventId);

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    private static function attemptKey(string $key): string
    {
        $key = Str\trim($key);

        if ('' === $key || Str\length($key) > GuestMessage::IDEMPOTENCY_KEY_MAXIMUM) {
            throw new ApiException(ErrorCode::IdempotencyKeyRequired, 'guest_message.idempotency_key_invalid');
        }

        return $key;
    }

    /** @return array{?string, list<GuestChannel>} Send to {name} again's one guest, or null for everyone not reached, and the channels picked */
    private function resendOf(Request $request): array
    {
        $body = Input::body($request, Type\shape([
            'guestId' => Type\optional(Type\nullable(Type\string())),
            'channels' => Type\vec(Type\string()),
        ], true));

        return [$body['guestId'] ?? null, $this->guestMessageChannels->read($body['channels'])];
    }

    /**
     * @param list<GuestChannel> $channels
     *
     * @return non-empty-list<string>
     */
    private function resendTo(GuestMessage|Event $message, ?string $guestId, array $channels): array
    {
        if (null !== $guestId) {
            $this->notReached->assertResendable($message, $guestId, $channels);

            return [$guestId];
        }

        $guestIds = $this->notReached->resendable($message)['guestIds'];

        return [] === $guestIds ? throw ApiException::conflict('guest_message.not_resendable') : $guestIds;
    }

    private function recovered(string $eventId, GuestMessageSent $sent): JsonResponse
    {
        $this->guestMessagesChanged->onEvent($eventId);

        return new JsonResponse([
            'id' => $sent->id->toRfc4122(),
            'queued' => (object) $sent->queued,
            'notSent' => (object) $sent->notSent,
            'held' => $sent->held,
        ], Response::HTTP_ACCEPTED);
    }

    /** @return Type\TypeInterface<string> */
    private static function kindType(): Type\TypeInterface
    {
        return Type\union(Type\literal_scalar(GuestMessageKind::Message->value), Type\literal_scalar(GuestMessageKind::Invitation->value));
    }

    /** @return array{Event, GuestMessage|Event} */
    private function recoveryMessage(string $eventId, string $messageId): array
    {
        if (BeforeYouComeNoticeInterface::ID === $messageId) {
            $event = $this->event($eventId);

            return [$event, $event];
        }

        return $this->eventAndMessage($eventId, $messageId);
    }

    /** @return array{Event, GuestMessage} */
    private function eventAndMessage(string $eventId, string $messageId): array
    {
        $event = $this->event($eventId);

        return [$event, $this->guestMessageRepository->findOneOn($event, $messageId) ?? throw ApiException::notFound('access.not_found')];
    }

    /** A time as the pages write it, turned to UTC; null when it does not read as one, so a press left out runs its twenty seconds from now. */
    private static function instant(?string $at): ?DateTimeImmutable
    {
        if (null === $at) {
            return null;
        }

        $parsed = DateTimeImmutable::createFromFormat(\DATE_ATOM, $at) ?: DateTimeImmutable::createFromFormat('Y-m-d\\TH:i:s.vP', $at);

        return false === $parsed ? null : $parsed->setTimezone(new DateTimeZone('UTC'));
    }

    private function moment(?string $at): ?DateTimeImmutable
    {
        if (null === $at) {
            return null;
        }

        return self::instant($at) ?? throw ApiException::validation([$this->guestMessageSender->violation('at', 'validation.guest_message_later_required', code: 'later_required')]);
    }

    /** @return Type\TypeInterface<string> */
    private static function audienceType(): Type\TypeInterface
    {
        return Type\union(Type\literal_scalar(GuestMessage::ALL), Type\literal_scalar(GuestMessage::CHOSEN), Type\literal_scalar(GuestMessage::CONDITIONS));
    }

    private function managesGuests(Event $event): bool
    {
        return $this->holds($event, Permission::GuestsManage);
    }

    private function holds(Event $event, Permission $permission): bool
    {
        return $this->membershipDirectory->grantsOnEvent($this->user(), $event->getOrganisation()->getId(), $event->getId())?->holds($permission) ?? false;
    }

    private function guestOn(Event $event, string $guestId): Guest
    {
        return $this->guestRepository->findOneInEvent($event->getId(), Uuid::fromString($guestId)) ?? throw ApiException::notFound('access.not_found');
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
