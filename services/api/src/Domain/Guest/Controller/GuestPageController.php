<?php

declare(strict_types=1);

namespace App\Domain\Guest\Controller;

use App\Domain\Event\CalendarFeed\FeedLinkIssuer;
use App\Domain\Guest\Arrival\CheckInCodes;
use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\GuestRules;
use App\Domain\Guest\Http\GuestPageCard;
use App\Domain\Guest\Http\GuestPageEvent;
use App\Domain\Guest\Http\GuestSerialiser;
use App\Domain\Guest\Link\InvitationLinks;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Guest\Reply\GuestAnswers;
use App\Domain\Guest\Reply\GuestAskAgain;
use App\Domain\Menu\Pick\GuestMenu;
use App\Domain\Menu\Pick\MealPicks;
use App\Domain\Menu\Pick\ServedMeals;
use App\Domain\Messaging\GuestMessages\GuestMessageLooks;
use App\Domain\Messaging\GuestMessages\GuestPageMessages;
use App\Domain\Messaging\GuestMessages\GuestPageMessageSender;
use App\Domain\Messaging\GuestMessages\GuestPageWriting;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\RunOfShow\GuestProgramme;
use App\Domain\Seating\SharedSeats;
use App\Entity\Guest;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\GuestPagePhase;
use App\Enum\GuestReply;
use App\Enum\GuestReplySource;
use App\Enum\WhatsAppConsentSource;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Policy\PublicAccess;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Locale\FormerMember;
use App\Locale\SupportedLocales;
use App\Realtime\SubscriberTokenIssuer;
use App\Repository\GuestRepository;
use DateTimeInterface;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The token is a credential, so it travels in the body, never the URL, where request logs would keep it. */
final readonly class GuestPageController
{
    public function __construct(
        private InvitationLinks $invitationLinks,
        private GuestPageEvent $guestPageEvent,
        private GuestPageCard $guestPageCard,
        private RateLimiterFactoryInterface $guestLinkWrongPersonLimiter,
        private GuestAnswers $guestAnswers,
        private GuestRules $guestRules,
        private GuestNeedsRecord $guestNeedsRecord,
        private GuestRepository $guestRepository,
        private TranslatorInterface $translator,
        private EntityManagerInterface $entityManager,
        private GuestProgramme $guestProgramme,
        private SharedSeats $sharedSeats,
        private SubscriberTokenIssuer $subscriberTokenIssuer,
        private CheckInCodes $checkInCodes,
        private MealPicks $mealPicks,
        private GuestMenu $guestMenu,
        private ServedMeals $servedMeals,
        private WhatsAppConsents $whatsAppConsents,
        private GuestAskAgain $guestAskAgain,
        private GuestPageMessages $guestPageMessages,
        private GuestPageMessageSender $guestPageMessageSender,
        private GuestMessageLooks $guestMessageLooks,
        private MembershipDirectoryInterface $membershipDirectory,
        private Security $security,
        private ClockInterface $clock,
        private FormerMember $formerMember,
    ) {
    }

    /** Records nothing: mail scanners and link previews open every link first (RFC 9110 §9.2.1). */
    #[Route('/api/guest-links/page', name: 'guest_links_page', methods: ['POST'])]
    #[PublicAccess]
    public function page(Request $request): JsonResponse
    {
        return $this->answered($this->guest($request));
    }

    #[Route('/api/guest-links/messages', name: 'guest_links_messages_send', methods: ['POST'])]
    #[PublicAccess]
    public function sendMessage(Request $request): JsonResponse
    {
        $body = Input::body($request, Type\shape(['token' => Type\string(), 'body' => Type\string()]));
        $message = $this->guestPageMessageSender->send($body['token'], $body['body']);

        return new JsonResponse([
            'id' => $message->getId()->toRfc4122(),
            'receivedAt' => $message->getReceivedAt()->format(DateTimeInterface::ATOM),
        ], Response::HTTP_CREATED);
    }

    #[Route('/api/guest-links/messages/seen', name: 'guest_links_messages_seen', methods: ['POST'])]
    #[PublicAccess]
    public function seen(Request $request): Response
    {
        $body = Input::body($request, Type\shape(['token' => Type\string(), 'messages' => Type\vec(Type\string())]));
        $guest = $this->invitationLinks->guestFor($body['token']) ?? throw ApiException::notFound('access.not_found');
        $event = $guest->getEvent();
        $user = $this->security->getUser();

        if (!$user instanceof User || null === $this->membershipDirectory->grantsOnEvent($user, $event->getOrganisation()->getId(), $event->getId())) {
            $this->guestMessageLooks->record($guest, $body['messages']);
        }

        return new Response(status: Response::HTTP_NO_CONTENT);
    }

    /** `emailLink` is true for a reply confirmed from one of the invitation email's answer links (sc-1291), which the host's list names; `whatsAppLink` and `whatsAppReminderLink` for a Coming confirmed from the WhatsApp invitation's or reminder's Yes button (sc-46343, sc-187551). `whatsApp` is the ticked Send me updates on WhatsApp, with its words as shown (sc-3950), recorded only once the answer is: a refused send records no agreement. Refused 422 for an answer the page does not offer, for WhatsApp words left out, a place that is not the guest's, or one sent as unnamed that has a name (sc-48740), or a need it does not know (sc-3778), and 422 `guest_not_household` for `coming` false from a guest not invited as a household (sc-5223), 409 `event_paused` or `event_concluded` by the event's phase, and 409 `replies_closed` from the start; answers the page as it now stands. */
    #[Route('/api/guest-links/reply', name: 'guest_links_reply', methods: ['POST'])]
    #[PublicAccess]
    public function reply(Request $request): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'token' => Type\string(),
            'answer' => Type\string(),
            'emailLink' => Type\optional(Type\bool()),
            'whatsAppLink' => Type\optional(Type\bool()),
            'whatsAppReminderLink' => Type\optional(Type\bool()),
            'companions' => Type\optional(Type\vec(Type\shape([
                'id' => Type\string(),
                'fullName' => Type\string(),
                'coming' => Type\bool(),
                'needs' => Type\optional(Type\nullable(self::needsShape())),
            ]))),
            'needs' => Type\optional(Type\nullable(self::needsShape())),
            'unnamed' => Type\optional(Type\vec(Type\shape([
                'id' => Type\string(),
                'coming' => Type\bool(),
                'needs' => Type\optional(Type\nullable(self::needsShape())),
            ]))),
            'whatsApp' => Type\optional(Type\nullable(WhatsAppConsents::shown())),
            'coming' => Type\optional(Type\bool()),
        ]));
        $guest = $this->invitationLinks->guestFor($body['token']) ?? throw ApiException::notFound('access.not_found');
        $answer = GuestReply::tryFrom($body['answer']);
        $whatsApp = $body['whatsApp'] ?? null;

        if (null === $answer || GuestReply::NoReply === $answer) {
            throw ApiException::validation([[
                'propertyPath' => 'answer',
                'message' => $this->translator->trans('validation.guest_answer_unknown'),
                'code' => ErrorCode::ValidationFailed->value,
            ]]);
        }

        if (null !== $whatsApp) {
            $this->whatsAppConsents->assertShown($whatsApp);
        }

        $this->guestAnswers->answer(
            $guest,
            $answer,
            $this->guestRules->pageReply($body['companions'] ?? [], $body['needs'] ?? null, $body['unnamed'] ?? [], $body['coming'] ?? null),
            source: match (true) {
                GuestReply::Coming === $answer && ($body['whatsAppReminderLink'] ?? false) => GuestReplySource::WhatsAppReminderLink,
                GuestReply::Coming === $answer && ($body['whatsAppLink'] ?? false) => GuestReplySource::WhatsAppLink,
                $body['emailLink'] ?? false => GuestReplySource::EmailLink,
                default => GuestReplySource::GuestPage,
            },
        );

        if (null !== $whatsApp) {
            $this->whatsAppConsents->byGuest($guest, WhatsAppConsentSource::CheckAndSend, $whatsApp);
        }

        return $this->answered($guest);
    }

    /** When to ask a Not sure yet guest again (sc-1363): `when` is one of the options the page offers now, `never` among them, and `on` the day the page showed under it (null for `never`). Refused 409 `reply_changed` once the reply is no longer Not sure yet, 409 by the event's phase, and 422 for an option not offered now or whose day is no longer `on`, with nothing saved; answers the page as it now stands. */
    #[Route('/api/guest-links/ask-again', name: 'guest_links_ask_again', methods: ['POST'])]
    #[PublicAccess]
    public function askAgain(Request $request): JsonResponse
    {
        $body = Input::body($request, Type\shape(['token' => Type\string(), 'when' => Type\string(), 'on' => Type\nullable(Type\string())]));
        $guest = $this->invitationLinks->guestFor($body['token']) ?? throw ApiException::notFound('access.not_found');

        $this->guestAskAgain->choose($guest, $body['when'], $body['on']);

        return $this->answered($guest);
    }

    /** Update what the kitchen should know (sc-3780): a Coming guest's needs alone, after Reply by too, until the start; refused 422 unless the reply is Coming, and 409 as an answer is by the phase and the start. Answers the page as it now stands. */
    #[Route('/api/guest-links/needs', name: 'guest_links_needs', methods: ['POST'])]
    #[PublicAccess]
    public function needs(Request $request): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'token' => Type\string(),
            'needs' => Type\optional(Type\nullable(self::needsShape())),
            'companions' => Type\optional(Type\vec(Type\shape([
                'id' => Type\string(),
                'needs' => self::needsShape(),
            ]))),
            'unnamed' => Type\optional(Type\vec(Type\shape([
                'id' => Type\string(),
                'needs' => self::needsShape(),
            ]))),
        ]));
        $guest = $this->invitationLinks->guestFor($body['token']) ?? throw ApiException::notFound('access.not_found');
        [$own, $companions, $unnamed] = $this->guestRules->kitchen($body['needs'] ?? null, $body['companions'] ?? [], $body['unnamed'] ?? []);

        $this->guestAnswers->kitchen($guest, $own, $companions, $unnamed);

        return $this->answered($guest);
    }

    /** A meal for each person coming (sc-3907): the guest's and each named companion's answers, sent after the kitchen note so its allergens count. Refused 409 `event_paused` or `event_concluded` by the event's phase, 422 by MealPicks's rules with nothing saved, and 409 `meal_picks_closed` for a changed answer on a closed course, once the open ones are saved. Answers the page as it now stands. */
    #[Route('/api/guest-links/meals', name: 'guest_links_meals', methods: ['POST'])]
    #[PublicAccess]
    public function meals(Request $request): JsonResponse
    {
        $body = Input::body($request, Type\shape(['token' => Type\string(), 'picks' => MealPicks::sent()]));
        $guest = $this->invitationLinks->guestFor($body['token']) ?? throw ApiException::notFound('access.not_found');
        $this->guestAnswers->refuseByPhase($guest);

        $this->mealPicks->send($guest, $body['picks']);

        return $this->answered($guest);
    }

    /**
     * sc-3777's needs without the private note, which belongs to the hosts alone.
     *
     * @return Type\TypeInterface<array{allergies?: list<string>, diet?: list<string>, access?: list<string>, otherAllergy?: ?string, otherDiet?: ?string, otherAccess?: ?string}>
     */
    private static function needsShape(): Type\TypeInterface
    {
        return Type\shape([
            'allergies' => Type\optional(Type\vec(Type\string())),
            'diet' => Type\optional(Type\vec(Type\string())),
            'access' => Type\optional(Type\vec(Type\string())),
            'otherAllergy' => Type\optional(Type\nullable(Type\string())),
            'otherDiet' => Type\optional(Type\nullable(Type\string())),
            'otherAccess' => Type\optional(Type\nullable(Type\string())),
        ]);
    }

    private function answered(Guest $guest): JsonResponse
    {
        $event = $guest->getEvent();
        $zone = new DateTimeZone($event->getTimeZone());
        $reply = $guest->getReply();
        $repliedAt = $guest->getRepliedAt();
        $places = $this->guestRepository->findCompanionsOf($guest);
        $named = Vec\filter($places, static fn (Guest $place): bool => null !== $place->getFullName());
        $unnamed = Vec\filter($places, static fn (Guest $place): bool => null === $place->getFullName());
        $needs = $this->guestNeedsRecord->of([$guest, ...$places]);
        $needsOf = static fn (Guest $person): array => GuestSerialiser::needs($person, $needs[$person->getId()->toRfc4122()] ?? GuestNeeds::none(), note: false);
        $phase = $this->guestAnswers->phase($guest);
        $seating = $this->sharedSeats->of($guest);

        return new JsonResponse([
            'guest' => [
                'fullName' => $guest->getFullName(),
                'greetAs' => $guest->getGreetAs(),
                'reply' => null === $reply || GuestReply::NoReply === $reply || null === $repliedAt ? null : [
                    'answer' => $reply->value,
                    'at' => $repliedAt->setTimezone($zone)->format(\DATE_ATOM),
                    'recordedBy' => $this->formerMember->named($guest->getReplyRecordedBy()),
                ],
                'needs' => $needsOf($guest),
                'places' => Iter\count($places),
                'household' => $guest->isInvitedAsHousehold(),
                'coming' => !$guest->isInvitedAsHousehold() || !$guest->isNotComingByGuest(),
                'companions' => Vec\map(
                    $named,
                    static fn (Guest $companion): array => [
                        'id' => $companion->getId()->toRfc4122(),
                        'fullName' => $companion->getFullName(),
                        'coming' => !$companion->isNotComingByGuest(),
                        'namedByGuest' => $companion->isNamedByGuest(),
                        'needs' => $needsOf($companion),
                    ],
                ),
                'unnamed' => Vec\map(
                    $unnamed,
                    static fn (Guest $place): array => [
                        'id' => $place->getId()->toRfc4122(),
                        'coming' => !$place->isNotComingByGuest(),
                        'needs' => $needsOf($place),
                    ],
                ),
            ],
            'language' => [
                'chosen' => $guest->getChosenLanguage(),
                'host' => $guest->getLanguage(),
                'organisation' => SupportedLocales::narrow($event->getOrganisation()->getLocale()),
            ],
            'event' => $this->guestPageEvent->of($event, $phase),
            'card' => $this->guestPageCard->of($event, $phase),
            'phase' => $phase->value,
            'started' => $this->guestAnswers->started($guest),
            'onTheDay' => $this->guestAnswers->onTheDay($guest),
            'answersOpen' => $this->guestAnswers->open($guest),
            'answersClosedOn' => $this->guestAnswers->closedOn($guest),
            'askAgain' => $this->guestAskAgain->page($guest),
            'calendarFeed' => $this->calendarFeed($guest),
            'whatsApp' => ['offered' => $this->whatsAppConsents->offered($guest)],
            'checkInCode' => $this->checkInCodes->of($guest),
            'programme' => $this->guestProgramme->of($event, $phase),
            'canWrite' => GuestPageWriting::allowed($guest, $this->clock->now()),
            'hostMessages' => $this->guestPageMessages->of($guest),
            'guestMessages' => $this->guestPageMessages->sentBy($guest),
            'meals' => [
                'you' => $guest->getId()->toRfc4122(),
                'courses' => $this->guestMenu->menu($event),
                ...$this->servedMeals->of([$guest, ...$named]),
            ],
            // Absent, not null, before the tables are shared (sc-4022).
            ...null === $seating ? [] : ['seating' => $seating],
        ], headers: ['Cache-Control' => 'no-store']);
    }

    /** A hub token for the event's bare signal to ask again (sc-4022): it carries no guest's data, so every link of the event shares one topic. */
    #[Route('/api/guest-links/subscriptions', name: 'guest_links_subscribe', methods: ['POST'])]
    #[PublicAccess]
    public function subscribe(Request $request): JsonResponse
    {
        $issued = $this->subscriberTokenIssuer->issueForGuestPages($this->guest($request)->getEvent()->getId());

        return new JsonResponse([
            'token' => $issued->token,
            'expiresAt' => $issued->expiresAt->format(\DATE_ATOM),
        ]);
    }

    /** The guest's own language menu (sc-3790): kept on the guest, so the link opens in it on any device, and never on an account. Refused 422 for a language Soirely does not offer. */
    #[Route('/api/guest-links/language', name: 'guest_links_language', methods: ['POST'])]
    #[PublicAccess]
    public function language(Request $request): Response
    {
        $body = Input::body($request, Type\shape(['token' => Type\string(), 'language' => Type\string()]));
        $guest = $this->invitationLinks->guestFor($body['token']) ?? throw ApiException::notFound('access.not_found');

        if (!Iter\contains(SupportedLocales::ALL, $body['language'])) {
            throw ApiException::validation([[
                'propertyPath' => 'language',
                'message' => $this->translator->trans('validation.guest_language_unknown'),
                'code' => ErrorCode::ValidationFailed->value,
            ]]);
        }

        $guest->choseLanguage($body['language']);
        $this->entityManager->flush();

        return new Response(status: Response::HTTP_NO_CONTENT);
    }

    /** Add to calendar's feed, the path on this API, as each client puts its own API address in front: only for Coming while the event is Live (sc-3627). */
    private function calendarFeed(Guest $guest): ?string
    {
        $token = $guest->getLinkToken();

        return null === $token || GuestReply::Coming !== $guest->getReply() || GuestPagePhase::Live !== $this->guestAnswers->phase($guest)
            ? null
            : GuestCalendarFeedController::PATH . $token . FeedLinkIssuer::SUFFIX;
    }

    /** "Not {full name}? Tell us": flags the guest for the hosts and changes nothing else. Refused 429 after 5 an hour on one link, so a replaced link's budget never reaches the new one. */
    #[Route('/api/guest-links/wrong-person', name: 'guest_links_wrong_person', methods: ['POST'])]
    #[PublicAccess]
    public function wrongPerson(Request $request): Response
    {
        $token = $this->token($request);
        $guest = $this->invitationLinks->guestFor($token) ?? throw ApiException::notFound('access.not_found');
        $limit = $this->guestLinkWrongPersonLimiter->create(\hash('sha256', $token))->consume();

        if (!$limit->isAccepted()) {
            throw ApiException::tooManyAttempts('limits.tries', $limit->getRetryAfter());
        }

        $this->invitationLinks->flag($guest);

        return new Response(status: Response::HTTP_NO_CONTENT);
    }

    private function guest(Request $request): Guest
    {
        return $this->invitationLinks->guestFor($this->token($request)) ?? throw ApiException::notFound('access.not_found');
    }

    private function token(Request $request): string
    {
        return Input::body($request, Type\shape(['token' => Type\string()]))['token'];
    }
}
