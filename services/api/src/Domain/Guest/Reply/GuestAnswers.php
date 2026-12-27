<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reply;

use App\Audit\Auditor;
use App\Domain\Event\Model\ReplyDeadline;
use App\Domain\Guest\GuestListPublisher;
use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\GuestRules;
use App\Domain\Guest\Invitation\GuestInvitations;
use App\Domain\Guest\Model\CompanionChoice;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Guest\Model\PageReply;
use App\Domain\Guest\Model\PlaceChoice;
use App\Domain\Guest\Model\RecordedReply;
use App\Domain\Messaging\GuestReplies\GuestReplyRecorder;
use App\Entity\Guest;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\GuestPagePhase;
use App\Enum\GuestReply;
use App\Enum\GuestReplySource;
use App\Enum\NeedKind;
use App\Http\Exception\ApiException;
use App\Repository\GuestRepository;
use DateTimeZone;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** A guest's answer from their own page (sc-1439): one current reply, replaced by the next, open until the event starts and while it is neither paused nor over (sc-3591). */
final readonly class GuestAnswers
{
    public const string ANSWERED = 'guest.answered';

    public const string RECORDED = 'guest.reply_recorded';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private GuestListPublisher $guestListPublisher,
        private GuestRepository $guestRepository,
        private GuestRules $guestRules,
        private GuestNeedsRecord $guestNeedsRecord,
        private ClockInterface $clock,
        private GuestInvitations $guestInvitations,
        private GuestReplyRecorder $guestReplyRecorder,
        private ReplyReceipts $replyReceipts,
    ) {
    }

    public const string KITCHEN = 'guest.kitchen_updated';

    /** Until the start, in the event's own zone, and only while the event is Live; Reply by closes it earlier unless a host reopened this guest (sc-3780). */
    public function open(Guest $guest): bool
    {
        return GuestPagePhase::Live === $this->phase($guest) && !$this->started($guest) && null === $this->closedOn($guest);
    }

    /** The day answers closed for this guest by Reply by; null while they may answer, or once a host let them change their reply. */
    public function closedOn(Guest $guest): ?string
    {
        return null === $guest->getRepliesReopenedAt() ? ReplyDeadline::closedOn($guest->getEvent(), $this->clock->now()) : null;
    }

    /** Refused 409 `event_paused` or `event_concluded` while the event's phase takes no answers. */
    public function refuseByPhase(Guest $guest): void
    {
        $refusal = $this->phase($guest)->refusal();

        if (null !== $refusal) {
            throw new ApiException($refusal, ErrorCode::EventPaused === $refusal ? 'guest.event_paused' : 'guest.event_concluded');
        }
    }

    public function phase(Guest $guest): GuestPagePhase
    {
        $event = $guest->getEvent();

        return GuestPagePhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $event->getEndedAt(), $this->clock->now());
    }

    public function started(Guest $guest): bool
    {
        return $this->clock->now() >= $guest->getEvent()->getStartsAt();
    }

    /** From 00:00 on the start date until the end, both in the event's zone (sc-24381): the day a Coming guest's page leads with the way in. */
    public function onTheDay(Guest $guest): bool
    {
        $event = $guest->getEvent();
        $zone = new DateTimeZone($event->getTimeZone());
        $now = $this->clock->now();

        return $now->setTimezone($zone)->format('Y-m-d') >= $event->getStartsAt()->setTimezone($zone)->format('Y-m-d') && $now < $event->getEndsAt();
    }

    /** Refused 409 `event_paused` while paused, `event_concluded` once over, `replies_closed` from the start or after Reply by, and a recorded reply, which invites a guest not yet invited, `event_state_invalid` unless the phase allows `invite` (sc-52829); the same answer again keeps its date. Needs go only with Coming (sc-3778), keep the hosts' note, and may drop a host's access need but never add one (422, nothing saved). A recorded Coming with nobody in a household ticked is refused 422 (sc-164526), where the guest's own page reads it as Not coming. */
    public function answer(Guest $guest, GuestReply $reply, ?PageReply $page = null, ?RecordedReply $recorded = null, GuestReplySource $source = GuestReplySource::GuestPage): void
    {
        $page ??= new PageReply([], null);
        $changed = $this->entityManager->wrapInTransaction(function () use ($guest, $reply, $page, $recorded, $source): bool {
            $this->guestRepository->holdEventOf($guest->getId());
            $this->entityManager->refresh($guest, LockMode::PESSIMISTIC_WRITE);

            $this->refuseByPhase($guest);

            if (null !== $recorded && !$guest->isInvited()) {
                $this->guestInvitations->assertInvitable($guest->getEvent());
            }

            if ($this->started($guest) || null !== $this->closedOn($guest)) {
                throw new ApiException(ErrorCode::RepliesClosed, 'guest.replies_closed');
            }

            if (null !== $recorded && !$recorded->replace && null === $guest->getReplyRecordedHow() && !Iter\contains([null, GuestReply::NoReply], $guest->getReply())) {
                throw new ApiException(ErrorCode::ReplyIsTheirs, 'guest.reply_is_theirs');
            }

            if (false === $page->coming && !$guest->isInvitedAsHousehold()) {
                throw new ApiException(ErrorCode::GuestNotHousehold, 'guest.not_household');
            }

            $places = $this->guestRepository->findCompanionsOf($guest);
            [$placed, $unnamed] = $this->chosen($places, $page);
            $household = self::householdReply($guest, $reply, $page, $places);

            if (null !== $recorded && $household !== $reply) {
                throw ApiException::validation([$this->guestRules->violation('companions', 'validation.guest_household_tick_who')]);
            }
            $reply = $household;
            $needs = GuestReply::Coming === $reply ? $this->needs($guest, $page, $placed, $unnamed) : [];

            $previous = $guest->getReply();
            $replied = null === $recorded
                ? $guest->reply($reply, $this->clock->now(), $source)
                : $guest->reply($reply, $this->clock->now(), GuestReplySource::Host, $recorded->by, $recorded->how);
            $chose = false;

            if ($guest->isInvitedAsHousehold() && (GuestReply::Coming === $reply || null !== $page->coming)) {
                $was = $guest->isNotComingByGuest();
                $guest->markComingByGuest($page->coming ?? true);
                $chose = $was !== $guest->isNotComingByGuest();
            }

            foreach ($placed as [$place, $choice]) {
                $was = self::state($place);
                $place->nameByGuest($choice->fullName, $choice->nameKey);
                $place->markComingByGuest($choice->coming);
                $chose = $was !== self::state($place) || $chose;
            }

            foreach ($unnamed as [$place, $choice]) {
                $was = self::state($place);
                $place->markComingByGuest($choice->coming);
                $chose = $was !== self::state($place) || $chose;
            }
            $noted = false;

            foreach ($needs as [$person, $theirs]) {
                $noted = $this->guestNeedsRecord->write($person, $theirs, null) || $noted;
            }

            if ($chose || $noted) {
                $guest->raiseVersion();
            }

            if (!$replied && !$chose && !$noted) {
                return false;
            }

            if (null === $recorded) {
                $this->auditor->record(self::ANSWERED, 'Guest', $guest->getId());
            } else {
                $guest->raiseVersion();
                $this->auditor->record(self::RECORDED, 'Guest', $guest->getId(), Actor::User, $recorded->by->getId(), $recorded->by->getName(), [
                    'reply' => [$previous?->value, $reply->value],
                    'how' => [null, $recorded->how->value],
                ]);
            }

            $this->entityManager->flush();

            if ($replied || $chose) {
                $this->guestReplyRecorder->replied($guest, $previous);

                if (GuestReplySource::WhatsAppButton === $source || GuestReplySource::WhatsAppReminderButton === $source) {
                    $this->replyReceipts->cancel($guest);
                } else {
                    $this->replyReceipts->changed($guest, null !== $recorded);
                }
            }

            return true;
        });

        if ($changed) {
            $event = $guest->getEvent();
            $this->guestListPublisher->publish($event);
        }
    }

    /**
     * Update what the kitchen should know (sc-3780): a Coming guest's needs alone, after Reply by as before it, until the start; the reply and who fills the places stay as they are. Refused as an answer is by the phase and the start, 422 unless the reply is Coming, and 422 as an answer is for a place that is not the guest's.
     *
     * @param list<array{string, GuestNeeds}> $companions a named companion's needs, by their id
     * @param list<array{string, GuestNeeds}> $unnamed    a place nobody named, by its id
     */
    public function kitchen(Guest $guest, ?GuestNeeds $own, array $companions, array $unnamed): void
    {
        $changed = $this->entityManager->wrapInTransaction(function () use ($guest, $own, $companions, $unnamed): bool {
            $this->guestRepository->holdEventOf($guest->getId());
            $this->entityManager->refresh($guest, LockMode::PESSIMISTIC_WRITE);

            $this->refuseByPhase($guest);

            if ($this->started($guest)) {
                throw new ApiException(ErrorCode::RepliesClosed, 'guest.replies_closed');
            }

            if (GuestReply::Coming !== $guest->getReply()) {
                throw ApiException::validation([$this->guestRules->violation('answer', 'validation.guest_kitchen_not_coming')]);
            }

            $places = $this->guestRepository->findCompanionsOf($guest);
            $byId = Dict\from_entries(Vec\map($places, static fn (Guest $place): array => [$place->getId()->toRfc4122(), $place]));
            $page = new PageReply(
                Vec\map($companions, static function (array $one) use ($byId): CompanionChoice {
                    $place = $byId[$one[0]] ?? null;

                    return new CompanionChoice($one[0], $place?->getFullName() ?? '', $place?->getNameKey() ?? '', !($place?->isNotComingByGuest() ?? false), $one[1]);
                }),
                $own,
                Vec\map($unnamed, static fn (array $one): PlaceChoice => new PlaceChoice($one[0], !(($byId[$one[0]] ?? null)?->isNotComingByGuest() ?? false), $one[1])),
            );
            [$placed, $left] = $this->chosen($places, $page);
            $noted = false;

            foreach ($this->needs($guest, $page, $placed, $left) as [$person, $theirs]) {
                $noted = $this->guestNeedsRecord->write($person, $theirs, null) || $noted;
            }

            if (!$noted) {
                return false;
            }

            $guest->raiseVersion();
            $this->auditor->record(self::KITCHEN, 'Guest', $guest->getId());
            $this->entityManager->flush();

            return true;
        });

        if ($changed) {
            $this->guestListPublisher->publish($guest->getEvent());
        }
    }

    /**
     * Each choice with the place it names by id: a companion's, or one nobody named, which a name fills (sc-48740); a place left unnamed only by its own id. Refused 422 for an id that is not one of this guest's places, or not an unnamed one left unnamed, and for one sent twice.
     *
     * @param list<Guest> $places
     *
     * @return array{list<array{Guest, CompanionChoice}>, list<array{Guest, PlaceChoice}>}
     */
    private function chosen(array $places, PageReply $page): array
    {
        $byId = Dict\from_entries(Vec\map($places, static fn (Guest $place): array => [$place->getId()->toRfc4122(), $place]));
        $violations = [];
        $seen = [];

        foreach ($page->companions as $index => $choice) {
            if (!Iter\contains_key($byId, $choice->id) || Iter\contains_key($seen, $choice->id)) {
                $violations[] = $this->guestRules->violation("companions[{$index}].id", 'validation.guest_companion_unknown');
            }

            $seen[$choice->id] = true;
        }

        foreach ($page->unnamed as $index => $one) {
            $place = $byId[$one->id] ?? null;

            if (null === $place || null !== $place->getFullName() || Iter\contains_key($seen, $one->id)) {
                $violations[] = $this->guestRules->violation("unnamed[{$index}].id", 'validation.guest_companion_unknown');
            }

            $seen[$one->id] = true;
        }

        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }

        return [
            Vec\map($page->companions, static fn (CompanionChoice $choice): array => [$byId[$choice->id], $choice]),
            Vec\map($page->unnamed, static fn (PlaceChoice $one): array => [$byId[$one->id], $one]),
        ];
    }

    /**
     * @param list<array{Guest, CompanionChoice}> $placed
     * @param list<array{Guest, PlaceChoice}>     $unnamed
     *
     * @return list<array{Guest, GuestNeeds}>
     */
    private function needs(Guest $guest, PageReply $page, array $placed, array $unnamed): array
    {
        $sent = null === $page->needs ? [] : [['needs', $guest, $page->needs]];
        $violations = [];

        foreach ($placed as $index => [$place, $choice]) {
            if (null !== $choice->needs) {
                $sent[] = ["companions[{$index}].needs", $place, $choice->needs];
            }
        }

        foreach ($unnamed as $index => [$place, $choice]) {
            if (null !== $choice->needs) {
                $sent[] = ["unnamed[{$index}].needs", $place, $choice->needs];
            }
        }

        $records = $this->guestNeedsRecord->of(Vec\map($sent, static fn (array $one): Guest => $one[1]));
        $needs = [];

        foreach ($sent as [$path, $person, $typed]) {
            $was = $records[$person->getId()->toRfc4122()] ?? GuestNeeds::none();
            $added = Vec\filter(
                $typed->codesOf(NeedKind::Access),
                static fn (string $code): bool => NeedKind::OTHER !== $code && !Iter\contains($was->codesOf(NeedKind::Access), $code),
            );

            if ([] !== $added) {
                $violations[] = $this->guestRules->violation("{$path}.access", 'validation.guest_need_unknown');
            }

            $needs[] = [$person, new GuestNeeds($typed->codes, $typed->others, $was->note)];
        }

        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }

        return $needs;
    }

    /**
     * A household is Coming while anybody in it is (sc-5223): Coming with every toggle off is Not coming. A toggle not sent keeps the one saved.
     *
     * @param list<Guest> $places
     */
    private static function householdReply(Guest $guest, GuestReply $reply, PageReply $page, array $places): GuestReply
    {
        if (GuestReply::Coming !== $reply || !$guest->isInvitedAsHousehold() || false !== $page->coming) {
            return $reply;
        }

        $sent = Dict\from_entries([
            ...Vec\map($page->companions, static fn (CompanionChoice $choice): array => [$choice->id, $choice->coming]),
            ...Vec\map($page->unnamed, static fn (PlaceChoice $one): array => [$one->id, $one->coming]),
        ]);
        $anybody = Iter\any($places, static fn (Guest $place): bool => $sent[$place->getId()->toRfc4122()] ?? !$place->isNotComingByGuest());

        return $anybody ? $reply : GuestReply::NotComing;
    }

    /** @return array{?string, bool} */
    private static function state(Guest $place): array
    {
        return [$place->getFullName(), $place->isNotComingByGuest()];
    }
}
