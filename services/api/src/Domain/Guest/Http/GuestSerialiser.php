<?php

declare(strict_types=1);

namespace App\Domain\Guest\Http;

use App\Domain\Guest\GuestListPages;
use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Link\LinkReplacementReader;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Guest\Reminder\AskAgainSends;
use App\Domain\Guest\Reply\GuestAskAgain;
use App\Domain\Guest\Reply\ReplyReceiptRows;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestGroup;
use App\Entity\MealAnswer;
use App\Entity\SeatAssignment;
use App\Entity\SeatingRow;
use App\Entity\SeatingTable;
use App\Enum\GuestChannel;
use App\Enum\GuestReply;
use App\Enum\GuestStanding;
use App\Enum\MealAnswerKind;
use App\Enum\NeedKind;
use App\Locale\FormerMember;
use App\Locale\GuestLanguage;
use App\Locale\SupportedLocales;
use App\Repository\GuestGroupRepository;
use App\Repository\GuestRepository;
use App\Repository\MealAnswerRepository;
use App\Repository\SeatAssignmentRepository;
use DateTimeZone;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/** An event's guest list, each companion under their host; the clients sort it by name (sc-1468). Greet as goes to every reader, as how the guest is addressed and not a way to reach them (sc-3960). Without `contacts` the contact, language and needs keys are left out, not sent empty: Language goes with the contact details (sc-3790), needs with guests.manage (sc-3777), and so do the opt-outs (sc-3969), the WhatsApp agreement (sc-3950) and a guest's reply receipts (sc-4328). */
final readonly class GuestSerialiser
{
    public function __construct(
        private GuestRepository $guestRepository,
        private GuestListPages $guestListPages,
        private GuestNeedsRecord $guestNeedsRecord,
        private GuestGroupRepository $guestGroupRepository,
        private SeatAssignmentRepository $seatAssignmentRepository,
        private MealAnswerRepository $mealAnswerRepository,
        private GuestSuppressions $guestSuppressions,
        private WhatsAppConsents $whatsAppConsents,
        private AskAgainSends $askAgainSends,
        private ReplyReceiptRows $replyReceiptRows,
        private LinkReplacementReader $linkReplacementReader,
        private ClockInterface $clock,
        private TranslatorInterface $translator,
        private FormerMember $formerMember,
    ) {
    }

    /** @return array{guests: list<array<string, mixed>>, counts: array{people: int, guests: int, companions: int}, groups: list<array{id: string, name: string, counts: array{people: int, guests: int, companions: int}}>, ungrouped: array{people: int, guests: int, companions: int}} */
    public function list(Event $event, bool $contacts): array
    {
        $sends = $this->askAgainSends->of($event, $this->clock->now());
        $guests = [];
        /** @var array<string, array{guests: int, companions: int}> $tally by group id, '' for none */
        $tally = [];

        foreach ($this->guestListPages->hosts($event) as ['hosts' => $hosts, 'companions' => $everyCompanion]) {
            $companions = Dict\group_by($everyCompanion, static fn (Guest $companion): string => $companion->getHost()?->getId()->toRfc4122() ?? '');
            $needs = $contacts ? $this->guestNeedsRecord->of([...$hosts, ...$everyCompanion]) : null;
            $seats = self::seats($this->seatAssignmentRepository->findOfGuests($everyCompanion));
            $meals = self::meals($this->mealAnswerRepository->findFor($everyCompanion));

            foreach ($hosts as $host) {
                $theirs = $companions[$host->getId()->toRfc4122()] ?? [];
                $guests[] = $this->guest($host, $theirs, $needs, $seats, $meals, $sends[$host->getId()->toRfc4122()] ?? null);
                $group = $host->getGroup()?->getId()->toRfc4122() ?? '';
                $tally[$group] = ['guests' => ($tally[$group]['guests'] ?? 0) + 1, 'companions' => ($tally[$group]['companions'] ?? 0) + Iter\count($theirs)];
            }
        }

        $none = ['guests' => 0, 'companions' => 0];

        return [
            'guests' => $guests,
            'counts' => self::counts([
                'guests' => Math\sum(Vec\map($tally, static fn (array $one): int => $one['guests'])),
                'companions' => Math\sum(Vec\map($tally, static fn (array $one): int => $one['companions'])),
            ]),
            'groups' => Vec\map($this->guestGroupRepository->findOnEvent($event), static fn (GuestGroup $group): array => [
                ...self::group($group),
                'counts' => self::counts($tally[$group->getId()->toRfc4122()] ?? $none),
            ]),
            'ungrouped' => self::counts($tally[''] ?? $none),
        ];
    }

    /**
     * @param array{guests: int, companions: int} $tally
     *
     * @return array{people: int, guests: int, companions: int}
     */
    private static function counts(array $tally): array
    {
        return ['people' => $tally['guests'] + $tally['companions'], 'guests' => $tally['guests'], 'companions' => $tally['companions']];
    }

    /**
     * One host's row as the list has it, with their companions under them: what adding a guest answers, without building the whole list (sc-131206).
     *
     * @return array<string, mixed>
     */
    public function row(Guest $host, bool $contacts): array
    {
        $companions = $this->guestRepository->findCompanionsOf($host);

        return $this->guest($host, $companions, $contacts ? $this->guestNeedsRecord->of([$host, ...$companions]) : null, self::seats($this->seatAssignmentRepository->findOfGuests($companions)), self::meals($this->mealAnswerRepository->findFor($companions)), $this->askAgainSends->of($host->getEvent(), $this->clock->now())[$host->getId()->toRfc4122()] ?? null);
    }

    /**
     * @param list<SeatAssignment> $assignments
     *
     * @return array<string, array{kind: string, name: string}>
     */
    private static function seats(array $assignments): array
    {
        return Dict\from_entries(Vec\map($assignments, static fn (SeatAssignment $assignment): array => [$assignment->getGuest()->getId()->toRfc4122(), self::seat($assignment)]));
    }

    /**
     * Where a companion sits, so removing them asks first (sc-4013): a row by its label, which each client words.
     *
     * @return array{kind: string, name: string}
     */
    public static function seat(SeatAssignment $assignment): array
    {
        $place = $assignment->getPlace();

        return match (true) {
            $place instanceof SeatingTable => ['kind' => 'table', 'name' => $place->getName()],
            $place instanceof SeatingRow => ['kind' => 'row', 'name' => $place->getLabel()],
            default => ['kind' => 'seat', 'name' => $place->getName()],
        };
    }

    /**
     * The companions with a meal chosen, so removing them asks first (sc-3907): any answer stored but skipped.
     *
     * @param list<MealAnswer> $answers
     *
     * @return array<string, true>
     */
    private static function meals(array $answers): array
    {
        return Dict\from_entries(Vec\map(
            Vec\filter($answers, static fn (MealAnswer $answer): bool => MealAnswerKind::Skipped !== $answer->getKind()),
            static fn (MealAnswer $answer): array => [$answer->getPerson()->getId()->toRfc4122(), true],
        ));
    }

    /** @return array{id: string, name: string} */
    public static function group(GuestGroup $group): array
    {
        return ['id' => $group->getId()->toRfc4122(), 'name' => $group->getName()];
    }

    /**
     * @param list<Guest>                                      $companions
     * @param ?array<string, GuestNeeds>                       $needs      everybody's by id for a reader with guests.manage, null for anyone else
     * @param array<string, array{kind: string, name: string}> $seats      where each seated companion sits, by id
     * @param array<string, true>                              $meals      the companions with a meal chosen, by id
     * @param ?array{sent: bool, pending: bool}                $send       their own day's ask, once its 10:00 has come (sc-1363)
     *
     * @return array<string, mixed>
     */
    private function guest(Guest $host, array $companions, ?array $needs, array $seats, array $meals, ?array $send): array
    {
        $reply = $host->getReply() ?? GuestReply::NoReply;
        $contacts = null !== $needs;
        $needsOf = static fn (Guest $person): array => null === $needs ? [] : ['needs' => self::needs($person, $needs[$person->getId()->toRfc4122()] ?? GuestNeeds::none(), note: true)];
        $zone = new DateTimeZone($host->getEvent()->getTimeZone());
        $invitedAt = $host->getInvitedAt();
        $reopenedAt = $host->getRepliesReopenedAt();
        $recordedHow = $host->getReplyRecordedHow();
        $group = $host->getGroup();

        return [
            'id' => $host->getId()->toRfc4122(),
            'fullName' => $this->name($host),
            'erasedAt' => $host->getErasedAt()?->format(\DATE_ATOM),
            'greetAs' => $host->getGreetAs(),
            'group' => null === $group ? null : self::group($group),
            'walkIn' => $host->isWalkIn(),
            'invitedAsHousehold' => $host->isInvitedAsHousehold(),
            'coming' => !$host->isInvitedAsHousehold() || !$host->isNotComingByGuest(),
            'arrival' => CheckInSerialiser::arrival($host, $zone),
            ...$contacts ? [
                'email' => $host->getEmail(),
                'mobile' => $host->getMobile(),
                'language' => $host->getLanguage(),
                'chosenLanguage' => $host->getChosenLanguage(),
                'messageLanguage' => GuestLanguage::forMessage($host),
            ] : [],
            'reply' => $reply->value,
            'repliedAt' => GuestReply::NoReply === $reply ? null : $host->getRepliedAt()?->setTimezone($zone)->format(\DATE_ATOM),
            'replySource' => GuestReply::NoReply === $reply ? null : $host->getReplySource()?->value,
            'replyRecorded' => GuestReply::NoReply === $reply || null === $recordedHow ? null : [
                'by' => $this->formerMember->named($host->getReplyRecordedBy()) ?? '',
                'how' => $recordedHow->value,
            ],
            'askAgain' => GuestAskAgain::host($host, $send),
            'repliesReopened' => null === $reopenedAt ? null : [
                'by' => $this->formerMember->named($host->getRepliesReopenedBy()) ?? '',
                'at' => $reopenedAt->setTimezone($zone)->format(\DATE_ATOM),
            ],
            'invitation' => null === $invitedAt ? null : [
                'at' => $invitedAt->setTimezone($zone)->format(\DATE_ATOM),
                'how' => $host->getInvitationMethod()?->value,
                'by' => $host->getInvitedBy()?->getName(),
            ],
            ...$needsOf($host),
            'companions' => Vec\map($companions, fn (Guest $companion): array => [
                'seat' => $seats[$companion->getId()->toRfc4122()] ?? null,
                'meal' => $meals[$companion->getId()->toRfc4122()] ?? false,
                'id' => $companion->getId()->toRfc4122(),
                'fullName' => $this->name($companion),
                'erased' => $companion->isErased(),
                'state' => self::companionState(GuestStanding::of($reply, companion: true, invited: $host->isInvited(), notComingByGuest: $companion->isNotComingByGuest(), household: $host->isInvitedAsHousehold())),
                'coming' => !$companion->isNotComingByGuest(),
                'namedByGuest' => $companion->isNamedByGuest(),
                'arrival' => CheckInSerialiser::arrival($companion, $zone),
                ...$needsOf($companion),
            ]),
        ];
    }

    /** An erased guest or companion reads Erased guest wherever the list or the details name them, on every client (sc-30193). */
    private function name(Guest $person): ?string
    {
        return $person->isErased() ? $this->translator->trans('guest.erased_name') : $person->getFullName();
    }

    /**
     * Codes, never words: each client words them in its reader's language (sc-3777), with who changed them last and when, in the event's zone (sc-3778). The guest's own page never has the note.
     *
     * @return array<string, mixed>
     */
    public static function needs(Guest $person, GuestNeeds $needs, bool $note): array
    {
        $at = $person->getNeedsChangedAt();

        return [
            ...Dict\from_entries(Vec\map(NeedKind::cases(), static fn (NeedKind $kind): array => [$kind->field(), $needs->codesOf($kind)])),
            ...Dict\from_entries(Vec\map(NeedKind::cases(), static fn (NeedKind $kind): array => [$kind->otherField(), $needs->otherOf($kind)])),
            ...$note ? ['note' => $needs->note] : [],
            'changed' => null === $at ? null : [
                'by' => $person->isNeedsChangedByGuest() ? 'guest' : 'hosts',
                'at' => $at->setTimezone(new DateTimeZone($person->getEvent()->getTimeZone()))->format(\DATE_ATOM),
            ],
        ];
    }

    /** @return 'notYetInvited'|'held'|'coming'|'notComing' */
    public static function companionState(GuestStanding $standing): string
    {
        return match (true) {
            GuestStanding::NotYetInvited === $standing => 'notYetInvited',
            $standing->isHeld() => 'held',
            GuestStanding::Declined === $standing => 'notComing',
            default => 'coming',
        };
    }

    /** @return array<string, mixed> */
    public function details(Guest $host, bool $contacts): array
    {
        return [
            ...$this->row($host, $contacts),
            ...$contacts ? [
                'organisationLanguage' => SupportedLocales::narrow($host->getEvent()->getOrganisation()->getLocale()),
                'optOuts' => $this->optOuts($host),
                'whatsAppConsent' => $this->whatsAppConsent($host),
                'replyReceipts' => $this->replyReceiptRows->of($host),
                'linkReplacement' => $this->linkReplacementReader->of($host),
            ] : [],
            'added' => [
                'at' => $host->getCreatedAt()->format(\DATE_ATOM),
                'by' => $host->getAddedBy()?->getName(),
            ],
        ];
    }

    /** @return ?array{at: string, by: 'guest'|'host', how: ?string, recordedBy: ?string} the agreement in force on the number now on the row, the host's with how they heard it and who recorded it */
    private function whatsAppConsent(Guest $guest): ?array
    {
        $agreement = $this->whatsAppConsents->inForce($guest);

        return null === $agreement ? null : [
            'at' => $agreement->at->setTimezone(new DateTimeZone($guest->getEvent()->getTimeZone()))->format(\DATE_ATOM),
            'by' => $agreement->source->isTheGuests() ? 'guest' : 'host',
            'how' => $agreement->how?->value,
            'recordedBy' => $agreement->recordedBy,
        ];
    }

    /** @return array<string, ?string> when the address now on each row stopped this organisation's messages on that channel (sc-3969), with guests.manage alone */
    private function optOuts(Guest $guest): array
    {
        $organisation = $guest->getEvent()->getOrganisation()->getId();

        return Dict\from_entries(Vec\map(GuestChannel::cases(), fn (GuestChannel $channel): array => [
            $channel->field(),
            $this->guestSuppressions->optedOutSince($organisation, $channel, GuestChannel::Email === $channel ? $guest->getEmail() : $guest->getMobile())?->format(\DATE_ATOM),
        ]));
    }
}
