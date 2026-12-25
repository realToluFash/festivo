<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow;

use App\Audit\Auditor;
use App\Domain\Menu\Interfaces\MenuPublishedInterface;
use App\Domain\RunOfShow\Card\RunOfShowCards;
use App\Domain\RunOfShow\Cue\Texts\CueCorrections;
use App\Domain\RunOfShow\Http\ScheduleSerialiser;
use App\Domain\RunOfShow\Interfaces\ScheduleRanInterface;
use App\Domain\RunOfShow\Model\CourseChoice;
use App\Domain\RunOfShow\Model\ItemDetails;
use App\Domain\RunOfShow\Model\MovePlace;
use App\Domain\RunOfShow\Model\PressLoss;
use App\Domain\RunOfShow\Model\Replayed;
use App\Domain\Staff\Erasure\StaffingWriteListener;
use App\Entity\Event;
use App\Entity\ScheduleItem;
use App\Entity\SchedulePress;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\PressKind;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Repository\ScheduleItemRepository;
use App\Repository\SchedulePressRepository;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Each change runs under a lock on the event's row, so two adds sent together cannot both pass the limit, and is published whole to the event's schedule topic (sc-3893), with a bare signal to its room screens to ask again (sc-3897). */
final readonly class ScheduleEditor
{
    public const string ADDED = 'run_of_show.item_added';

    public const string CHANGED = 'run_of_show.item_changed';

    public const string DELETED = 'run_of_show.item_deleted';

    public const string NOTICE_DISMISSED = 'run_of_show.course_notice_dismissed';

    public const array PRESSED = [
        'start' => 'run_of_show.item_started',
        'done' => 'run_of_show.item_finished',
        'skip' => 'run_of_show.item_skipped',
    ];

    /** A press timed later than this past the server's clock is taken as pressed now. */
    private const string AHEAD_AT_MOST = '+5 seconds';

    public function __construct(
        private ScheduleItemRepository $scheduleItemRepository,
        private SchedulePressRepository $schedulePressRepository,
        private ScheduleSerialiser $scheduleSerialiser,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private SchedulePublisher $schedulePublisher,
        private MenuPublishedInterface $menuPublished,
        private RunOfShowCards $runOfShowCards,
        private ScheduleRanInterface $scheduleRan,
        private ScheduleRules $scheduleRules,
        private CueCorrections $cueCorrections,
        private ClockInterface $clock,
    ) {
    }

    /** The limit is checked before anything is saved. Undo after a delete sends `$amongTies`, the place among the items that start with it that it had. */
    public function add(Event $event, ItemDetails $details, ?CourseChoice $course, User $by, ?int $amongTies = null): ScheduleItem
    {
        $menuMoved = false;
        $item = $this->locked($event, function () use ($event, $details, $course, $by, $amongTies, &$menuMoved): ScheduleItem {
            if ($this->scheduleItemRepository->countOnEvent($event) >= ScheduleItem::PER_EVENT_MAXIMUM) {
                throw new ApiException(ErrorCode::ScheduleItemLimit, 'run_of_show.item_limit', parameters: ['{max}' => ScheduleItem::PER_EVENT_MAXIMUM]);
            }

            self::refuseAnOwner($event, $details);
            $item = new ScheduleItem($event, $details->title, $details->startsAt, $by);
            self::describe($item, $details, $by);

            if (null === $amongTies) {
                $this->lastAmongTies($item);
            } else {
                $this->backAmongTies($item, $amongTies, $by);
            }

            $this->entityManager->persist($item);
            $menuMoved = $this->linking($item, $course, $by);
            $this->auditor->record(self::ADDED, 'ScheduleItem', $item->getId(), Actor::User, $by->getId(), $by->getName(), Auditor::diff([], self::recorded($item)));

            return $item;
        });

        $this->published($event, $menuMoved);

        return $item;
    }

    /** Needs the version it read; a colleague's change since is 412 with the item as it now stands in `current`. */
    public function change(Event $event, ScheduleItem $item, ?string $ifMatch, ItemDetails $details, ?CourseChoice $course, User $by): ScheduleItem
    {
        if (null === $ifMatch || '*' === Str\trim($ifMatch)) {
            throw new ApiException(ErrorCode::PreconditionRequired, 'run_of_show.version_required');
        }

        $menuMoved = false;
        $this->locked($event, function () use ($event, $item, $ifMatch, $details, $course, $by, &$menuMoved): void {
            $this->entityManager->refresh($item);

            if (!EntityTag::matches($ifMatch, EntityTag::of($item->getVersion()))) {
                $name = $item->getChangedBy()?->getName();

                throw new ApiException(ErrorCode::PreconditionFailed, 'run_of_show.changed_since', members: ['current' => $this->scheduleSerialiser->item($item), 'changedBy' => $name]);
            }

            self::refuseAnOwner($event, $details);
            $before = self::recorded($item);
            $cues = $this->cueCorrections->before($event);
            self::describe($item, $details, $by);
            $item->dismissCourseNotice();

            if ([$before['startsAt'], $before['place']] !== [$item->getStartsAt()->format('Y-m-d\TH:i'), $item->getPlace()]) {
                $this->lastAmongTies($item);
            }

            $menuMoved = $this->linking($item, $course, $by);
            $this->cueCorrections->after($event, $cues);
            $changes = Auditor::diff($before, self::recorded($item));

            if ([] !== $changes) {
                $this->auditor->record(self::CHANGED, 'ScheduleItem', $item->getId(), Actor::User, $by->getId(), $by->getName(), $changes);
            }
        });

        $this->published($event, $menuMoved);

        return $item;
    }

    /** A press that changes nothing is still kept, so a late earlier press can make it count, unless it would have changed another item on its track; the same key answers as the first time and changes and publishes nothing (sc-3895, sc-83209). One taken sends its track's card (sc-66580). */
    public function press(Event $event, ScheduleItem $item, PressKind $kind, DateTimeImmutable $pressedAt, string $key, string $fingerprint, User $by, bool $fromCard = false): void
    {
        [$loss, $sentAgain] = $this->locked($event, function () use ($event, $item, $kind, $pressedAt, $key, $fingerprint, $by, $fromCard): array {
            $sent = $this->schedulePressRepository->findOneByKey($event, $by, $key);

            if (null !== $sent) {
                if ($sent->getFingerprint() !== $fingerprint) {
                    throw new ApiException(ErrorCode::IdempotencyKeyReused, 'run_of_show.idempotency_key_reused');
                }

                if ($sent->isSetAside()) {
                    return [new PressLoss(ErrorCode::TrackBusy, $sent->getSetAsideFor()), true];
                }

                return [$this->replay($event)->losses[$sent->getId()->toRfc4122()] ?? self::answered($sent), true];
            }

            $actor = $event->isStaffingErased() ? null : $by;
            $press = new SchedulePress($event, $item, $kind, $this->clamped($event, $pressedAt), $key, $fingerprint, $actor, $actor?->getName(), $fromCard);
            $this->entityManager->persist($press);
            $this->entityManager->flush();

            $overreach = PressReplay::overreach($this->scheduleItemRepository->findOnEvent($event), $this->schedulePressRepository->findStandingOnEvent($event), $press);

            if (null !== $overreach) {
                $press->setAside($overreach->to);
                $press->setAnswer($overreach->code->value);

                return [$overreach, false];
            }

            $replayed = $this->writeReplayed($event);
            $loss = $replayed->losses[$press->getId()->toRfc4122()] ?? null;
            $press->setAnswer($loss?->code->value);

            if (null === $loss) {
                $this->auditor->record(self::PRESSED[$kind->value], 'ScheduleItem', $item->getId(), Actor::User, $by->getId(), $by->getName(), ['pressedAt' => [null, $press->getPressedAt()->format(\DATE_ATOM)]]);
                if (null !== $actor) {
                    $this->runOfShowCards->pressed($event, $press);
                }
            }

            return [$loss, false];
        });

        if (!$sentAgain) {
            $this->published($event);
            $this->scheduleRan->ran($event);
        }

        if (null !== $loss) {
            $zone = new DateTimeZone($event->getTimeZone());
            $to = $loss->to;

            throw new ApiException($loss->code, match ($loss->code) {
                ErrorCode::ItemFinished => 'run_of_show.item_finished',
                ErrorCode::ItemStarted => 'run_of_show.item_started',
                ErrorCode::TrackBusy => 'run_of_show.track_busy',
                default => 'run_of_show.item_not_started',
            }, members: null === $to || $event->isStaffingErased() ? [] : ['superseded_by' => [
                'name' => $to->getPressedByName(),
                'at' => $to->getPressedAt()->setTimezone($zone)->format(\DATE_ATOM),
            ]]);
        }
    }

    /**
     * @param array<string, int> $seen each track item's version the list was worked out from; any other track is 412
     *
     * @return array{0: int, 1: list<array{id: string, version: int, startsAt: string, tieOrder: int}>} how many items moved, and what Undo sends back: each version after the move, each start and place among ties before it
     */
    public function move(Event $event, ScheduleItem $item, MovePlace $place, array $seen, User $by): array
    {
        $menuMoved = false;
        [$before, $moved] = $this->locked($event, function () use ($event, $item, $place, $seen, $by, &$menuMoved): array {
            $id = $item->getId()->toRfc4122();
            $all = $this->scheduleItemRepository->findOnEvent($event);

            foreach ($all as $one) {
                $this->entityManager->refresh($one);
            }

            $item = Iter\search($all, static fn (ScheduleItem $one): bool => $one->getId()->toRfc4122() === $id);
            $track = null === $item ? [] : Vec\filter($all, static fn (ScheduleItem $one): bool => EventDay::track($one) === EventDay::track($item));
            $now = Dict\from_entries(Vec\map($track, static fn (ScheduleItem $one): array => [$one->getId()->toRfc4122(), $one->getVersion()]));

            if (null === $item || Dict\sort_by_key($now) !== Dict\sort_by_key($seen)) {
                throw new ApiException(ErrorCode::PreconditionFailed, 'run_of_show.move_changed_since', members: ['schedule' => $this->scheduleSerialiser->schedule($event)]);
            }

            if (Ripple::started($item)) {
                throw new ApiException(ErrorCode::ItemStarted, 'run_of_show.item_started');
            }

            if (!Iter\any(Ripple::places($track, $item), $place->sameAs(...))) {
                throw new ApiException(ErrorCode::PlaceNotOffered, 'run_of_show.place_not_offered');
            }

            $changes = Ripple::changes($track, $item, $place);
            $day = EventDay::of($item->getStartsAt());
            $outside = Vec\filter($track, fn (ScheduleItem $one): bool => Iter\contains_key($changes, $one->getId()->toRfc4122()) && !$this->fits($event, $day, $changes[$one->getId()->toRfc4122()]));

            if ([] !== $outside) {
                throw new ApiException(ErrorCode::MoveOutside, 'run_of_show.move_outside', parameters: $this->scheduleRules->window($event), members: ['movedOutside' => Vec\map($outside, static fn (ScheduleItem $one): array => ['id' => $one->getId()->toRfc4122(), 'title' => $one->getTitle(), 'startsAt' => $changes[$one->getId()->toRfc4122()]->format('Y-m-d\TH:i')])]);
            }

            $cues = $this->cueCorrections->before($event);
            $startOf = static fn (ScheduleItem $one): DateTimeImmutable => $changes[$one->getId()->toRfc4122()] ?? $one->getStartsAt();
            $landed = Vec\map([$item, ...Vec\filter($track, static fn (ScheduleItem $one): bool => Iter\contains_key($changes, $one->getId()->toRfc4122()))], static fn (ScheduleItem $one): string => $startOf($one)->format('Y-m-d H:i'));
            $tieOrders = [];
            $counts = [];

            foreach (Ripple::reordered($track, $item, $place) as $one) {
                $start = $startOf($one)->format('Y-m-d H:i');

                if (Iter\contains($landed, $start)) {
                    $tieOrders[$one->getId()->toRfc4122()] = $counts[$start] ?? 0;
                    $counts[$start] = ($counts[$start] ?? 0) + 1;
                }
            }

            $before = [];

            foreach ($track as $one) {
                $id = $one->getId()->toRfc4122();
                $start = $changes[$id] ?? null;
                $tieOrder = $tieOrders[$id] ?? $one->getTieOrder();

                if (null === $start && $tieOrder === $one->getTieOrder() && $one !== $item) {
                    continue;
                }

                $before[] = [$one, $one->getStartsAt()->format('Y-m-d\TH:i'), $one->getTieOrder()];

                if ($tieOrder !== $one->getTieOrder()) {
                    $this->auditor->record(self::CHANGED, 'ScheduleItem', $one->getId(), Actor::User, $by->getId(), $by->getName(), ['tieOrder' => [$one->getTieOrder(), $tieOrder]]);
                    $one->placeAmongTies($tieOrder);
                    $one->setChangedBy($by);
                }

                if (null !== $start) {
                    $menuMoved = $this->planned($one, $start, $by) || $menuMoved;
                }
            }

            $this->cueCorrections->after($event, $cues);

            return [$before, Iter\count($changes) + (Iter\contains_key($changes, $item->getId()->toRfc4122()) ? 0 : 1)];
        });

        $this->published($event, $menuMoved);

        return [$moved, Vec\map($before, static fn (array $was): array => ['id' => $was[0]->getId()->toRfc4122(), 'version' => $was[0]->getVersion(), 'startsAt' => $was[1], 'tieOrder' => $was[2]])];
    }

    /** @param list<array{id: string, version: int, startsAt: string, tieOrder: int}> $moved all restored, or none once any has changed since */
    public function undoMove(Event $event, array $moved, User $by): void
    {
        $menuMoved = false;
        $this->locked($event, function () use ($event, $moved, $by, &$menuMoved): void {
            $back = [];
            $cues = $this->cueCorrections->before($event);

            foreach ($moved as $was) {
                $item = Uuid::isValid($was['id']) ? $this->scheduleItemRepository->findOneInEvent($event->getId(), Uuid::fromString($was['id'])) : null;

                if (null !== $item) {
                    $this->entityManager->refresh($item);
                }

                if (null === $item || $item->getVersion() !== $was['version'] || Ripple::started($item)) {
                    throw new ApiException(ErrorCode::MoveUndoStale, 'run_of_show.move_undo_stale', members: ['changedItem' => $was['id']]);
                }

                $back[] = [$item, $this->scheduleRules->undone($event, $was['startsAt'], EventDay::of($item->getStartsAt())), $this->scheduleRules->undoneTieOrder($was['tieOrder'])];
            }

            foreach ($back as [$item, $start, $tieOrder]) {
                if ($tieOrder !== $item->getTieOrder()) {
                    $this->auditor->record(self::CHANGED, 'ScheduleItem', $item->getId(), Actor::User, $by->getId(), $by->getName(), ['tieOrder' => [$item->getTieOrder(), $tieOrder]]);
                    $item->placeAmongTies($tieOrder);
                }

                $item->setChangedBy($by);

                if ($start->format('Y-m-d H:i') !== $item->getStartsAt()->format('Y-m-d H:i')) {
                    $menuMoved = $this->planned($item, $start, $by) || $menuMoved;
                }
            }

            $this->cueCorrections->after($event, $cues);
        });

        $this->published($event, $menuMoved);
    }

    public function delete(Event $event, ScheduleItem $item, User $by): void
    {
        $linked = null !== $item->getCourse();
        $this->locked($event, function () use ($item, $by): void {
            $this->auditor->record(self::DELETED, 'ScheduleItem', $item->getId(), Actor::User, $by->getId(), $by->getName(), Auditor::diff(self::recorded($item), []));
            $this->entityManager->remove($item);
        });

        $this->published($event, $linked);
    }

    /** Dismissing is for everyone, and ends the notice the item's removed course raised. */
    public function dismissCourseNotice(Event $event, ScheduleItem $item, User $by): void
    {
        $this->locked($event, function () use ($item, $by): void {
            $this->entityManager->refresh($item);

            if (null === $item->getCourseRemovedAt()) {
                return;
            }

            $item->dismissCourseNotice();
            $item->setChangedBy($by);
            $this->auditor->record(self::NOTICE_DISMISSED, 'ScheduleItem', $item->getId(), Actor::User, $by->getId(), $by->getName(), []);
        });

        $this->published($event);
    }

    /**
     * Applies what a save sent for Course, and keeps a linked course's served time at its item's start (sc-3898): a link ends with the course keeping the time it last showed. A course held by another item is taken from it, which keeps its title and time, and the change is recorded on that item too.
     *
     * @return bool whether the menu shows something different now: a linked course's time, or a link that moved
     */
    private function linking(ScheduleItem $item, ?CourseChoice $choice, User $by): bool
    {
        $course = $choice ? $choice->course : $item->getCourse();
        $moved = null !== $course || null !== $item->getCourse();

        if (null !== $choice && $course !== $item->getCourse()) {
            if (null !== $course) {
                $holder = $this->scheduleItemRepository->findOneByCourse($course);

                if (null !== $holder && $holder !== $item) {
                    $before = self::recorded($holder);
                    $holder->linkCourse(null);
                    $holder->setChangedBy($by);
                    $this->entityManager->flush();
                    $this->auditor->record(self::CHANGED, 'ScheduleItem', $holder->getId(), Actor::User, $by->getId(), $by->getName(), Auditor::diff($before, self::recorded($holder)));
                }
            }

            $item->linkCourse($course);
        }

        $course?->setServedAt($item->getStartsAt()->format('H:i'));

        return $moved;
    }

    /** A new item, or one whose start or place is edited by hand, goes after the items on its track that already start then (sc-3894). */
    private function lastAmongTies(ScheduleItem $item): void
    {
        $id = $item->getId()->toRfc4122();
        $track = EventDay::track($item);
        $start = $item->getStartsAt()->format('Y-m-d H:i');
        $tieOrder = 0;

        foreach ($this->scheduleItemRepository->findOnEvent($item->getEvent()) as $one) {
            if ($one->getId()->toRfc4122() !== $id && EventDay::track($one) === $track && $one->getStartsAt()->format('Y-m-d H:i') === $start) {
                $tieOrder = Math\maxva($tieOrder, $one->getTieOrder() + 1);
            }
        }

        $item->placeAmongTies($tieOrder);
    }

    /** The items it goes ahead of keep their order behind it. */
    private function backAmongTies(ScheduleItem $item, int $at, User $by): void
    {
        $track = EventDay::track($item);
        $start = $item->getStartsAt()->format('Y-m-d H:i');
        $ties = Vec\filter($this->scheduleItemRepository->findOnEvent($item->getEvent()), static fn (ScheduleItem $one): bool => EventDay::track($one) === $track && $one->getStartsAt()->format('Y-m-d H:i') === $start);
        $item->placeAmongTies(Math\minva($at, Iter\count($ties)));

        foreach ($ties as $k => $one) {
            $tieOrder = $k < $item->getTieOrder() ? $k : $k + 1;

            if ($one->getTieOrder() !== $tieOrder) {
                $this->auditor->record(self::CHANGED, 'ScheduleItem', $one->getId(), Actor::User, $by->getId(), $by->getName(), ['tieOrder' => [$one->getTieOrder(), $tieOrder]]);
                $one->placeAmongTies($tieOrder);
                $one->setChangedBy($by);
            }
        }
    }

    private function fits(Event $event, string $day, DateTimeImmutable $start): bool
    {
        return ScheduleRules::fits($event, $start) && EventDay::of($start) === $day;
    }

    /** @return bool whether a linked course's served time moved with it */
    private function planned(ScheduleItem $item, DateTimeImmutable $start, User $by): bool
    {
        $before = self::recorded($item);
        $item->plan($start, $by);
        $this->auditor->record(self::CHANGED, 'ScheduleItem', $item->getId(), Actor::User, $by->getId(), $by->getName(), Auditor::diff($before, self::recorded($item)));

        return $this->linking($item, null, $by);
    }

    /** Its role can still be set once the event's staffing was erased, but nobody can be named (sc-206777). */
    private static function refuseAnOwner(Event $event, ItemDetails $details): void
    {
        if (null !== $details->ownerName) {
            StaffingWriteListener::refuse($event);
        }
    }

    private static function describe(ScheduleItem $item, ItemDetails $details, User $by): void
    {
        $item->describe($details->title, $details->startsAt, $details->lengthMinutes, $details->place, $details->ownerName, $details->ownerRole, $details->note, $details->fixedTime, $details->showToGuests, $by);
    }

    /**
     * @template T
     *
     * @param callable(): T $change
     *
     * @return T
     */
    private function locked(Event $event, callable $change): mixed
    {
        return $this->entityManager->wrapInTransaction(function () use ($event, $change): mixed {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $changed = $change();
            $this->entityManager->flush();

            return $changed;
        });
    }

    /** No later than the server's clock and a few seconds, and no earlier than the event's start (sc-3895). */
    private function clamped(Event $event, DateTimeImmutable $pressedAt): DateTimeImmutable
    {
        $latest = $this->clock->now()->modify(self::AHEAD_AT_MOST);
        $earliest = $event->getStartsAt();
        $at = $pressedAt > $latest ? $latest : $pressedAt;

        return ($at < $earliest ? $earliest : $at)->setTimezone(new DateTimeZone('UTC'));
    }

    private function replay(Event $event): Replayed
    {
        return PressReplay::of($this->scheduleItemRepository->findOnEvent($event), $this->schedulePressRepository->findStandingOnEvent($event));
    }

    /** Writes each item's state as the event's presses now leave it. */
    private function writeReplayed(Event $event): Replayed
    {
        $items = $this->scheduleItemRepository->findOnEvent($event);
        $replayed = PressReplay::of($items, $this->schedulePressRepository->findStandingOnEvent($event));

        foreach ($items as $item) {
            $run = $replayed->runs[$item->getId()->toRfc4122()];
            $item->setStartedAt($run->startedAt);
            $item->setEndedAt($run->endedAt);
            $item->setSkipped($run->skipped);
        }

        return $replayed;
    }

    /** A press sent again whose state the replay no longer refuses keeps the answer it was given the first time. */
    private static function answered(SchedulePress $press): ?PressLoss
    {
        $code = $press->getAnswer();

        return null === $code ? null : new PressLoss(ErrorCode::from($code), null);
    }

    private function published(Event $event, bool $menuMoved = false): void
    {
        $this->schedulePublisher->published($event);

        if ($menuMoved) {
            $this->menuPublished->published($event);
        }
    }

    /** @return array<string, mixed> */
    public static function recorded(ScheduleItem $item): array
    {
        return [
            'title' => $item->getTitle(),
            'startsAt' => $item->getStartsAt()->format('Y-m-d\TH:i'),
            'lengthMinutes' => $item->getLengthMinutes(),
            'place' => $item->getPlace(),
            'ownerName' => $item->getOwnerName(),
            'ownerRole' => $item->getOwnerRole(),
            'note' => $item->getNote(),
            'fixedTime' => $item->isFixedTime(),
            'showToGuests' => $item->isShownToGuests(),
            'course' => $item->getCourse()?->getName(),
        ];
    }
}
