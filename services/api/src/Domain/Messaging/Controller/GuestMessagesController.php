<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Controller;

use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\Audience\GuestConditions;
use App\Domain\Messaging\GuestMessages\GuestMessageChannels;
use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Domain\Messaging\GuestMessages\GuestMessagesChanged;
use App\Domain\Messaging\GuestMessages\GuestMessageSender;
use App\Domain\Messaging\GuestMessages\GuestMessageSerialiser;
use App\Domain\Messaging\GuestMessages\GuestReach;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\Interfaces\AutomaticSendsInterface;
use App\Domain\Messaging\Model\PlannedDelivery;
use App\Entity\Event;
use App\Entity\GuestMessage;
use App\Entity\User;
use App\Enum\ErrorCode;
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
        private AutomaticSendsInterface $automaticSends,
    ) {
    }

    /** The host's messages, and beside them each day's automatic send with anyone in its audience (sc-3974). */
    #[Route('/api/events/{eventId}/messages', name: 'guest_messages_list', methods: ['GET'])]
    #[InEvent(Permission::MessagesRead)]
    public function list(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);

        return new JsonResponse([
            'messages' => $this->guestMessageSerialiser->list($this->guestMessageRepository->findOn($event)),
            'automatic' => $this->automaticSends->list($event),
        ]);
    }

    /** A day's Reminders to answer opened (sc-3974): every guest in its audience, by name, with their delivery; the addresses only for those who manage guests. */
    #[Route('/api/events/{eventId}/messages/automatic/reminders/{day}', name: 'guest_messages_automatic', methods: ['GET'], requirements: ['day' => '\d{4}-\d{2}-\d{2}'])]
    #[InEvent(Permission::MessagesRead)]
    public function automatic(string $eventId, string $day): JsonResponse
    {
        $event = $this->event($eventId);

        return new JsonResponse(['send' => $this->automaticSends->details($event, $day, $this->managesGuests($event)) ?? throw ApiException::notFound('access.not_found')]);
    }

    #[Route('/api/events/{eventId}/messages/{messageId}', name: 'guest_messages_show', methods: ['GET'], requirements: ['messageId' => '[0-9a-f-]{36}'])]
    #[InEvent(Permission::MessagesRead)]
    public function show(string $eventId, string $messageId): JsonResponse
    {
        $event = $this->event($eventId);
        $message = $this->guestMessageRepository->findOneOn($event, $messageId) ?? throw ApiException::notFound('access.not_found');

        return new JsonResponse(['message' => $this->guestMessageSerialiser->details($message, $this->managesGuests($event))]);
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
    public function preview(string $eventId, string $guestId): JsonResponse
    {
        $event = $this->event($eventId);
        $guest = $this->guestRepository->findOneInEvent($event->getId(), Uuid::fromString($guestId));

        if (null === $guest || null !== $guest->getHost()) {
            throw ApiException::notFound('access.not_found');
        }

        $language = GuestLanguage::forMessage($guest);
        $email = $this->guestMessageNotice->notice($event, $guest, $guest->getFullName() ?? '', $language, preview: true);
        $sms = $this->guestMessageNotice->smsPreview($event, $guest, $language);
        $whatsApp = null === WhatsAppConsents::number($guest) ? null : $this->guestMessageNotice->whatsApp($event, $guest, $language, preview: true);

        return new JsonResponse([
            'guest' => [
                'id' => $guest->getId()->toRfc4122(),
                'name' => $guest->getFullName(),
                'greetAs' => $guest->getGreetAs(),
                'language' => $language,
                'languageFrom' => GuestLanguage::messageLanguageFrom($guest),
            ],
            'notices' => [
                ['channel' => 'email', 'subject' => $email->subject, 'text' => $email->body],
                ...null === $sms ? [] : [['channel' => 'sms', 'subject' => null, 'text' => $sms->text, 'parts' => $sms->count->parts, 'unicode' => $sms->count->unicode, 'characters' => $sms->count->characters, 'firstText' => $sms->first]],
                ...null === $whatsApp ? [] : [['channel' => 'whatsapp', 'subject' => null, 'text' => $whatsApp->body, 'button' => $whatsApp->subject]],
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
        ]));
        $event = $this->event($eventId);
        $plan = $this->guestMessageSender->check($event, $body['audience'], $body['guestIds'] ?? [], $body['follows'] ?? null, $this->guestConditions->read($event, $body['conditions'] ?? []), $this->guestMessageChannels->read($body['channels'] ?? null));

        return new JsonResponse([
            'people' => Iter\count($plan->deliveries),
            'toldByEmail' => $plan->toldByEmail(),
            'toldByTexts' => $plan->toldByTexts(),
            'cantBeTold' => Vec\map($plan->untold(), static fn (array $guest): array => $guest + ['reason' => $guest['reasons'][0]['reason']]),
            'cantBeToldByTexts' => Vec\map($plan->cantBeToldByTexts(), static fn (PlannedDelivery $delivery): array => [
                'guestId' => $delivery->recipientId->toRfc4122(),
                'name' => $delivery->name,
                'reason' => $delivery->notSent?->value,
            ]),
            'toldByWhatsApp' => $plan->toldByWhatsApp(),
            'insteadOfTexts' => $plan->insteadOfTexts,
            'cantBeToldByWhatsApp' => Vec\map($plan->cantBeToldByWhatsApp(), static fn (PlannedDelivery $delivery): array => [
                'guestId' => $delivery->recipientId->toRfc4122(),
                'name' => $delivery->name,
                'reason' => $delivery->notSent?->value,
            ]),
            'textsWaiting' => $plan->textsWaiting(),
            'textsHeld' => $plan->textsHeld(),
            'whatsAppWaiting' => $plan->whatsAppWaiting(),
            'whatsAppHeld' => $plan->whatsAppHeld(),
            'peopleWaiting' => $plan->peopleWaiting(),
            'credits' => $plan->credits(),
        ]);
    }

    /** 202 with how many email deliveries were queued and how many can't be told, even when none can: the message is on their pages all the same. `follows` names a message of this event whose conversation it continues. An `Idempotency-Key` the sender already sent on this event answers as that send, so a retry after a lost answer sends nothing twice. */
    #[Route('/api/events/{eventId}/messages', name: 'guest_messages_send', methods: ['POST'])]
    #[InEvent(Permission::MessagesManage)]
    public function send(Request $request, string $eventId): JsonResponse
    {
        $key = $request->headers->get('Idempotency-Key');
        $key = null === $key ? null : Str\trim($key);

        if ('' === $key || (null !== $key && Str\length($key) > GuestMessage::IDEMPOTENCY_KEY_MAXIMUM)) {
            throw new ApiException(ErrorCode::IdempotencyKeyRequired, 'guest_message.idempotency_key_invalid');
        }

        $body = Input::body($request, Type\shape([
            'audience' => self::audienceType(),
            'guestIds' => Type\optional(Type\vec(Type\string())),
            'subject' => Type\optional(Type\nullable(Type\string())),
            'message' => Type\string(),
            'conditions' => Type\optional(Type\mixed()),
            'follows' => Type\optional(Type\nullable(Type\string())),
            'channels' => Type\optional(Type\vec(Type\string())),
        ]));
        $event = $this->event($eventId);
        $sent = $this->guestMessageSender->send($event, $this->user(), $body['audience'], $body['guestIds'] ?? [], $body['subject'] ?? null, $body['message'], $body['follows'] ?? null, $this->guestConditions->read($event, $body['conditions'] ?? []), $this->guestMessageChannels->read($body['channels'] ?? null), $key);
        $this->guestMessagesChanged->onEvent($eventId);

        return new JsonResponse([
            'id' => $sent->id->toRfc4122(),
            'queued' => (object) $sent->queued,
            'notSent' => (object) $sent->notSent,
        ], Response::HTTP_ACCEPTED);
    }

    /** @return Type\TypeInterface<string> */
    private static function audienceType(): Type\TypeInterface
    {
        return Type\union(Type\literal_scalar(GuestMessage::ALL), Type\literal_scalar(GuestMessage::CHOSEN), Type\literal_scalar(GuestMessage::CONDITIONS));
    }

    private function managesGuests(Event $event): bool
    {
        return $this->membershipDirectory->grantsOnEvent($this->user(), $event->getOrganisation()->getId(), $event->getId())?->holds(Permission::GuestsManage) ?? false;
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
