<?php

declare(strict_types=1);

namespace App\Domain\Guest\Controller;

use App\Domain\Billing\Interfaces\HardLimitsInterface;
use App\Domain\Guest\GuestAdder;
use App\Domain\Guest\GuestEditor;
use App\Domain\Guest\GuestRules;
use App\Domain\Guest\Http\GuestSerialiser;
use App\Domain\Guest\Model\CompanionChoice;
use App\Domain\Guest\Model\GroupChoice;
use App\Domain\Guest\Model\PageReply;
use App\Domain\Guest\Model\PlaceChoice;
use App\Domain\Guest\Model\RecordedReply;
use App\Domain\Guest\Reply\GuestAnswers;
use App\Domain\Guest\Reply\GuestRepliesReopener;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\GuestReply;
use App\Enum\GuestReplyHow;
use App\Enum\GuestSource;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Policy\InEvent;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Http\IdempotencyKey;
use App\Http\Input;
use App\Realtime\SubscriberTokenIssuer;
use App\Repository\EventRepository;
use App\Repository\GuestRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** An event's guest list and adding to it (sc-1468); one guest's details and correcting them (sc-3773). */
final readonly class GuestsController
{
    public const int FROM_CONTACTS_MOST = 250;

    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private GuestRules $guestRules,
        private GuestAdder $guestAdder,
        private GuestEditor $guestEditor,
        private GuestRepository $guestRepository,
        private MembershipDirectoryInterface $membershipDirectory,
        private GuestSerialiser $guestSerialiser,
        private SubscriberTokenIssuer $subscriberTokenIssuer,
        private GuestRepliesReopener $guestRepliesReopener,
        private GuestAnswers $guestAnswers,
        private HardLimitsInterface $hardLimits,
    ) {
    }

    #[Route('/api/events/{eventId}/guests', name: 'guests_list', methods: ['GET'])]
    #[InEvent(Permission::GuestsRead)]
    public function list(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);

        return new JsonResponse($this->guestSerialiser->list($event, $this->seesContacts($event)));
    }

    /** Refused `validation_failed` on each field at once, and 409 `guest_already_listed` until `allowDuplicate`. A `group` by `name` is the group already called that, or one made with the guest (sc-3775); with `create` it is refused `validation.guest_group_name_taken` instead of joined (sc-5519). */
    #[Route('/api/events/{eventId}/guests', name: 'guests_add', methods: ['POST'])]
    #[InEvent(Permission::GuestsManage)]
    public function add(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $body = Input::body($request, Type\shape([
            'fullName' => Type\string(),
            'email' => Type\optional(Type\nullable(Type\string())),
            'mobile' => Type\optional(Type\nullable(Type\shape([
                'countryCode' => Type\string(),
                'number' => Type\string(),
            ]))),
            'companions' => Type\optional(Type\vec(Type\shape([
                'fullName' => Type\optional(Type\nullable(Type\string())),
                'needs' => Type\optional(Type\nullable(self::needsShape())),
            ]))),
            'needs' => Type\optional(Type\nullable(self::needsShape())),
            'language' => Type\optional(Type\nullable(Type\string())),
            'greetAs' => Type\optional(Type\nullable(Type\string())),
            'group' => Type\optional(Type\nullable(self::groupShape())),
            'invitedAsHousehold' => Type\optional(Type\bool()),
            'allowDuplicate' => Type\optional(Type\bool()),
            'checkContactMatches' => Type\optional(Type\bool()),
        ]));

        $new = $this->guestRules->guest(
            $body['fullName'],
            $body['email'] ?? null,
            $body['mobile'] ?? null,
            Vec\map($body['companions'] ?? [], static fn (array $companion): ?string => $companion['fullName'] ?? null),
            $body['language'] ?? null,
            $body['needs'] ?? null,
            Vec\map($body['companions'] ?? [], static fn (array $companion): ?array => $companion['needs'] ?? null),
            self::groupChoice($body['group'] ?? null),
            $body['greetAs'] ?? null,
            $body['invitedAsHousehold'] ?? false,
        );
        $key = $request->headers->has('Idempotency-Key')
            ? IdempotencyKey::sent($request, Guest::ADD_KEY_MAXIMUM, 'guest.idempotency_key_required')
            : null;
        $guest = $this->guestAdder->add($event, $new, $this->user(), $body['allowDuplicate'] ?? false, $body['checkContactMatches'] ?? false, $key);

        return new JsonResponse(['guest' => $this->guestSerialiser->row($guest, contacts: true)], Response::HTTP_CREATED);
    }

    /** Picked from a phone's contacts and checked on the review list (sc-7579): every row or none, `validation_failed` with each row's path (`guests[2].email`), and 403 `plan_limit_reached` for the batch as a whole. A name already listed is added. */
    #[Route('/api/events/{eventId}/guests/from-contacts', name: 'guests_add_from_contacts', methods: ['POST'])]
    #[InEvent(Permission::GuestsManage)]
    public function addFromContacts(Request $request, string $eventId): JsonResponse
    {
        return $this->addReviewedGuests($request, $eventId, GuestSource::Contacts);
    }

    #[Route('/api/events/{eventId}/guests/from-paste', name: 'guests_add_from_paste', methods: ['POST'])]
    #[InEvent(Permission::GuestsManage)]
    public function addFromPaste(Request $request, string $eventId): JsonResponse
    {
        return $this->addReviewedGuests($request, $eventId, GuestSource::Pasted);
    }

    /** The plan's people per event beside the people on the list, for the review list's room line before it adds (sc-7579). */
    #[Route('/api/events/{eventId}/guests/room', name: 'guests_room', methods: ['GET'])]
    #[InEvent(Permission::GuestsManage)]
    public function room(string $eventId): JsonResponse
    {
        return new JsonResponse($this->hardLimits->peopleRoom($this->event($eventId)));
    }

    #[Route('/api/events/{eventId}/guests/{guestId}', name: 'guests_show', methods: ['GET'])]
    #[InEvent(Permission::GuestsRead)]
    public function show(string $eventId, string $guestId): JsonResponse
    {
        $event = $this->event($eventId);

        return $this->tagged($this->guest($event, $guestId), $this->seesContacts($event));
    }

    /** The whole guest: a companion without an `id` is added and one left out removed; a body without `language`, `greetAs`, `needs`, `group` or `invitedAsHousehold`, or a companion without `needs`, keeps them, since a form that does not show a field never changes it. Needs If-Match (sc-3587). */
    #[Route('/api/events/{eventId}/guests/{guestId}', name: 'guests_update', methods: ['PUT'])]
    #[InEvent(Permission::GuestsManage)]
    public function update(Request $request, string $eventId, string $guestId): JsonResponse
    {
        $guest = $this->guest($this->event($eventId), $guestId);
        $body = Input::body($request, Type\shape([
            'fullName' => Type\string(),
            'email' => Type\optional(Type\nullable(Type\string())),
            'mobile' => Type\optional(Type\nullable(Type\shape([
                'countryCode' => Type\string(),
                'number' => Type\string(),
            ]))),
            'companions' => Type\optional(Type\vec(Type\shape([
                'id' => Type\optional(Type\nullable(Type\string())),
                'fullName' => Type\optional(Type\nullable(Type\string())),
                'needs' => Type\optional(Type\nullable(self::needsShape())),
            ]))),
            'needs' => Type\optional(Type\nullable(self::needsShape())),
            'language' => Type\optional(Type\nullable(Type\string())),
            'greetAs' => Type\optional(Type\nullable(Type\string())),
            'group' => Type\optional(Type\nullable(self::groupShape())),
            'invitedAsHousehold' => Type\optional(Type\bool()),
            'allowDuplicate' => Type\optional(Type\bool()),
            'erasedCompanionIds' => Type\optional(Type\vec(Type\string())),
        ]));
        $companions = $body['companions'] ?? [];

        $new = $this->guestRules->guest(
            $body['fullName'],
            $body['email'] ?? null,
            $body['mobile'] ?? null,
            Vec\map($companions, static fn (array $companion): ?string => $companion['fullName'] ?? null),
            Iter\contains_key($body, 'language') ? $body['language'] : $guest->getLanguage(),
            $body['needs'] ?? null,
            Vec\map($companions, static fn (array $companion): ?array => $companion['needs'] ?? null),
            Iter\contains_key($body, 'group') ? self::groupChoice($body['group']) : null,
            Iter\contains_key($body, 'greetAs') ? $body['greetAs'] : $guest->getGreetAs(),
            $body['invitedAsHousehold'] ?? null,
        );
        $ids = Vec\map($companions, static fn (array $companion): ?string => $companion['id'] ?? null);

        return $this->tagged(
            $this->guestEditor->edit($guest, $request->headers->get('If-Match'), $new, $ids, $this->user(), $body['allowDuplicate'] ?? false, $body['erasedCompanionIds'] ?? null),
            contacts: true,
        );
    }

    /** Let them change their reply (sc-3780): this guest may answer after Reply by, until the start; refused 409 `replies_open` while replies are open. */
    #[Route('/api/events/{eventId}/guests/{guestId}/reopen-replies', name: 'guests_reopen_replies', methods: ['POST'])]
    #[InEvent(Permission::GuestsManage)]
    public function reopenReplies(string $eventId, string $guestId): JsonResponse
    {
        return $this->tagged($this->guestRepliesReopener->reopen($this->guest($this->event($eventId), $guestId), $this->user()), contacts: true);
    }

    /** Record a reply (sc-3787): the guest's reply as a host heard it, marked as recorded by them, under the guest page's rules (GuestAnswers). Refused 422 without an answer or how they told you, and 409 `reply_is_theirs` over the guest's own answer unless `replace`. `companions` ticks each place, named or not, by its id, and `coming` a household's named guest (sc-164526). */
    #[Route('/api/events/{eventId}/guests/{guestId}/record-reply', name: 'guests_record_reply', methods: ['POST'])]
    #[InEvent(Permission::GuestsManage)]
    public function recordReply(Request $request, string $eventId, string $guestId): JsonResponse
    {
        $guest = $this->guest($this->event($eventId), $guestId);
        $body = Input::body($request, Type\shape([
            'answer' => Type\optional(Type\nullable(Type\string())),
            'how' => Type\optional(Type\nullable(Type\string())),
            'companions' => Type\optional(Type\vec(Type\shape(['id' => Type\string(), 'coming' => Type\bool()]))),
            'coming' => Type\optional(Type\nullable(Type\bool())),
            'replace' => Type\optional(Type\bool()),
        ]));
        $answer = GuestReply::tryFrom($body['answer'] ?? '');
        $how = GuestReplyHow::tryFrom($body['how'] ?? '');
        if (null === $answer || GuestReply::NoReply === $answer || null === $how) {
            throw ApiException::validation([
                ...null === $answer || GuestReply::NoReply === $answer ? [$this->guestRules->violation('answer', 'validation.guest_reply_choose')] : [],
                ...null === $how ? [$this->guestRules->violation('how', 'validation.guest_how_choose')] : [],
            ]);
        }

        $places = Dict\from_entries(Vec\map($this->guestRepository->findCompanionsOf($guest), static fn (Guest $place): array => [$place->getId()->toRfc4122(), $place]));
        $isUnnamed = static fn (array $one): bool => Iter\contains_key($places, $one['id']) && null === $places[$one['id']]->getFullName();
        $ticks = $body['companions'] ?? [];
        $page = new PageReply(
            Vec\map(
                Vec\filter($ticks, static fn (array $one): bool => !$isUnnamed($one)),
                static fn (array $one): CompanionChoice => new CompanionChoice($one['id'], ($places[$one['id']] ?? null)?->getFullName() ?? '', ($places[$one['id']] ?? null)?->getNameKey() ?? '', $one['coming']),
            ),
            null,
            Vec\map(Vec\filter($ticks, $isUnnamed), static fn (array $one): PlaceChoice => new PlaceChoice($one['id'], $one['coming'])),
            $body['coming'] ?? null,
        );

        $this->guestAnswers->answer($guest, $answer, $page, new RecordedReply($this->user(), $how, $body['replace'] ?? false));

        return $this->tagged($guest, contacts: true);
    }

    /** A hub token for this event's guest list and its headcount, and with seating.read its seating plan (sc-4025), with no payload so a reader of the list is never shown as having the plan open; each add and edit publishes the whole list there, without contacts, so a manager reads them again. */
    #[Route('/api/events/{eventId}/guests/subscriptions', name: 'guests_subscribe', methods: ['POST'])]
    #[InEvent(Permission::GuestsRead)]
    public function subscribe(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $seating = $this->membershipDirectory->grantsOnEvent($this->user(), $event->getOrganisation()->getId(), $event->getId())?->allows(Permission::SeatingRead) ?? false;
        $issued = $this->subscriberTokenIssuer->issueForEventGuests($event->getId(), $seating);

        return new JsonResponse([
            'token' => $issued->token,
            'expiresAt' => $issued->expiresAt->format(\DATE_ATOM),
        ]);
    }

    private function addReviewedGuests(Request $request, string $eventId, GuestSource $source): JsonResponse
    {
        $event = $this->event($eventId);
        $body = Input::body($request, Type\shape([
            'guests' => Type\vec(Type\shape([
                'fullName' => Type\string(),
                'email' => Type\optional(Type\nullable(Type\string())),
                'mobile' => Type\optional(Type\nullable(Type\shape([
                    'countryCode' => Type\string(),
                    'number' => Type\string(),
                ]))),
                'companions' => Type\optional(Type\int()),
            ])),
        ]));
        $rows = $body['guests'];

        if ([] === $rows || Iter\count($rows) > self::FROM_CONTACTS_MOST) {
            throw ApiException::validation([$this->guestRules->violation('guests', [] === $rows ? 'validation.guests_from_contacts_none' : 'validation.guests_from_contacts_too_many')]);
        }

        $news = [];
        $violations = [];

        foreach ($rows as $index => $row) {
            try {
                $news[] = $this->guestRules->guest($row['fullName'], $row['email'] ?? null, $row['mobile'] ?? null, Vec\fill(Type\uint()->coerce(Math\clamp($row['companions'] ?? 0, 0, Guest::COMPANIONS_MAXIMUM + 1)), null));
            } catch (ApiException $refused) {
                if (ErrorCode::ValidationFailed !== $refused->errorCode) {
                    throw $refused;
                }

                foreach ($refused->violations as $violation) {
                    $violations[] = [...$violation, 'propertyPath' => "guests[{$index}].{$violation['propertyPath']}"];
                }
            }
        }

        if ([] !== $violations || [] === $news) {
            throw ApiException::validation($violations);
        }

        $added = $this->guestAdder->addAll($event, $news, $this->user(), $source);

        return new JsonResponse(['added' => Iter\count($added)], Response::HTTP_CREATED);
    }

    /** @return Type\TypeInterface<array{id?: ?string, name?: ?string, create?: bool}> */
    private static function groupShape(): Type\TypeInterface
    {
        return Type\shape([
            'id' => Type\optional(Type\nullable(Type\string())),
            'name' => Type\optional(Type\nullable(Type\string())),
            'create' => Type\optional(Type\bool()),
        ]);
    }

    /** @param ?array{id?: ?string, name?: ?string, create?: bool} $group */
    private static function groupChoice(?array $group): GroupChoice
    {
        $id = $group['id'] ?? null;

        return new GroupChoice($id, null === $id ? $group['name'] ?? null : null, null === $id && ($group['create'] ?? false));
    }

    /** @return Type\TypeInterface<array{allergies?: list<string>, diet?: list<string>, access?: list<string>, otherAllergy?: ?string, otherDiet?: ?string, otherAccess?: ?string, note?: ?string}> */
    private static function needsShape(): Type\TypeInterface
    {
        return Type\shape([
            'allergies' => Type\optional(Type\vec(Type\string())),
            'diet' => Type\optional(Type\vec(Type\string())),
            'access' => Type\optional(Type\vec(Type\string())),
            'otherAllergy' => Type\optional(Type\nullable(Type\string())),
            'otherDiet' => Type\optional(Type\nullable(Type\string())),
            'otherAccess' => Type\optional(Type\nullable(Type\string())),
            'note' => Type\optional(Type\nullable(Type\string())),
        ]);
    }

    private function tagged(Guest $guest, bool $contacts): JsonResponse
    {
        return new JsonResponse(['guest' => $this->guestSerialiser->details($guest, $contacts)], Response::HTTP_OK, ['ETag' => EntityTag::of($guest->getVersion())]);
    }

    private function guest(Event $event, string $id): Guest
    {
        return $this->guestRepository->findHostOn($event, $id) ?? throw ApiException::notFound('access.not_found');
    }

    private function seesContacts(Event $event): bool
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
