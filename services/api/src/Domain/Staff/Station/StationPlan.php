<?php

declare(strict_types=1);

namespace App\Domain\Staff\Station;

use App\Audit\Auditor;
use App\Domain\Staff\Briefing\FinishedBriefings;
use App\Domain\Staff\StaffRosterPublisher;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\SeatingSection;
use App\Entity\StaffItemStation;
use App\Entity\StaffMember;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\RealtimeTopic;
use App\Enum\StationKind;
use App\Http\Exception\ApiException;
use App\Locale\NameNormaliser;
use App\Realtime\RealtimePublisher;
use App\Repository\SeatingSectionRepository;
use App\Repository\ServiceFiringRepository;
use App\Repository\StaffItemStationRepository;
use App\Repository\StaffMemberRepository;
use App\Repository\StaffStationRepository;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** An event's stations (sc-3910). Nobody is ever given a station but by a person doing it. */
final readonly class StationPlan
{
    public const string PLACE_ADDED = 'stations.place_added';

    public const string PLACE_RENAMED = 'stations.place_renamed';

    public const string PLACE_REMOVED = 'stations.place_removed';

    public const string PERSON_PLACED = 'stations.person_placed';

    public const string LEAD_SET = 'stations.lead_set';

    public const string FLOOR_LEAD_SET = 'stations.floor_lead_set';

    public const string ITEM_DISHED_AT = 'stations.item_dished_at';

    public const string WALK_ORDERED = 'stations.walk_ordered';

    public const string COVERED = 'stations.covered';

    public const string TEAM_MOVED = 'stations.team_moved';

    private const array SUGGESTED = ['door', 'bar', 'kitchen', 'stage', 'floor'];

    public function __construct(
        private EntityManagerInterface $entityManager,
        private StaffStationRepository $staffStationRepository,
        private StaffItemStationRepository $staffItemStationRepository,
        private StaffMemberRepository $staffMemberRepository,
        private SeatingSectionRepository $seatingSectionRepository,
        private DishedItemsReader $dishedItemsReader,
        private StationRules $stationRules,
        private Auditor $auditor,
        private StaffRosterPublisher $staffRosterPublisher,
        private FinishedBriefings $finishedBriefings,
        private RealtimePublisher $realtimePublisher,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        private ServiceFiringRepository $serviceFiringRepository,
    ) {
    }

    public function suggest(Event $event): void
    {
        $pass = $this->translator->trans('stations.pass');
        $this->entityManager->persist(new StaffStation($event, StationKind::Pass, $pass, NameNormaliser::key($pass), null, 0));

        foreach (self::SUGGESTED as $position => $key) {
            $name = $this->translator->trans('stations.place_suggested.' . $key);
            $this->entityManager->persist(new StaffStation($event, StationKind::Place, $name, NameNormaliser::key($name), null, $position + 1));
        }
    }

    public function addPlace(Event $event, string $name, User $by): StaffStation
    {
        return $this->changed($event, function () use ($event, $name, $by): StaffStation {
            $kept = $this->stationRules->placeName($event, $name, null);
            $last = Iter\last($this->staffStationRepository->findPlaces($event));
            $place = new StaffStation($event, StationKind::Place, $kept, NameNormaliser::key($kept), null, null === $last ? 0 : $last->getPosition() + 1);
            $this->entityManager->persist($place);
            $this->audit(self::PLACE_ADDED, $place, $by, ['name' => [null, $kept]]);

            return $place;
        });
    }

    public function renamePlace(StaffStation $place, string $name, User $by): void
    {
        $event = $place->getEvent();

        $this->changed($event, function () use ($event, $place, $name, $by): null {
            $this->refusePass($place);
            $kept = $this->stationRules->placeName($event, $name, $place);
            $this->audit(self::PLACE_RENAMED, $place, $by, ['name' => [$place->getName(), $kept]]);
            $place->setName($kept, NameNormaliser::key($kept));

            return null;
        });
    }

    public function removePlace(StaffStation $place, User $by): void
    {
        $this->changed($place->getEvent(), function () use ($place, $by): null {
            $this->refusePass($place);

            foreach ($this->staffMemberRepository->findBy(['station' => $place]) as $person) {
                $person->setStation(null);
            }

            foreach ($this->staffMemberRepository->findBy(['asWellStation' => $place]) as $person) {
                $person->setAsWellStation(null);
            }

            foreach ($this->staffItemStationRepository->findBy(['station' => $place]) as $row) {
                $this->entityManager->remove($row);
            }

            $this->audit(self::PLACE_REMOVED, $place, $by, ['name' => [$place->getName(), null]]);
            $this->entityManager->remove($place);

            return null;
        });
    }

    /** `$stationId` is a place's id or a seating section's; null takes them off. A lead who leaves stops leading. */
    public function place(StaffMember $person, ?string $stationId, User $by): void
    {
        $event = $person->getEvent();

        $this->changed($event, function () use ($event, $person, $stationId, $by): null {
            $this->placeWithin($event, $person, $stationId, $by);

            return null;
        });
    }

    /** As `place`, inside the caller's transaction. */
    public function placeWithin(Event $event, StaffMember $person, ?string $stationId, User $by): void
    {
        $to = null === $stationId ? null : $this->station($event, $stationId);
        $from = $person->getStation();

        if ($from === $to) {
            return;
        }

        if (null !== $from && $from->getLead() === $person) {
            $from->setLead(null);
        }

        $person->setStation($to);
        $person->setCover(null, null, null);
        $person->setStationsBy($by);
        $this->auditor->record(self::PERSON_PLACED, 'StaffMember', $person->getId(), Actor::User, $by->getId(), $by->getName(), [
            'station' => [$from?->getName(), $to?->getName()],
        ]);
    }

    /** Who's here's Cover (sc-3918): someone already here moves onto the station of someone who is not, who keeps their own place there. A lead who leaves stops leading. */
    public function cover(StaffMember $absent, StaffMember $mover, User $by): void
    {
        $this->changed($absent->getEvent(), function () use ($absent, $mover, $by): null {
            $to = $absent->getStation() ?? throw ApiException::validation([StationRules::violation('absent', 'whos_here.cover_no_station')]);
            $from = $mover->getStation();

            if ($from === $to || $mover === $absent) {
                throw ApiException::validation([StationRules::violation('mover', 'whos_here.cover_already_on', ['{station}' => $to->getName()])]);
            }

            if (null !== $from && $from->getLead() === $mover) {
                $from->setLead(null);
            }

            $mover->setStation($to);
            $mover->setCover($absent, $from?->getName(), $this->clock->now());
            $mover->setStationsBy($by);
            $this->auditor->record(self::COVERED, 'StaffMember', $mover->getId(), Actor::User, $by->getId(), $by->getName(), [
                'station' => [$from?->getName(), $to->getName()],
                'covering' => [null, $absent->getId()->toRfc4122()],
            ]);

            return null;
        });
    }

    /**
     * Team's move (sc-36034): As well adds the station until `$until`, their shift's end; Instead leaves every station for this one alone, as Cover does. `$check` runs under the event's lock, before anything changes.
     *
     * @param Closure(): void $check
     */
    public function team(StaffMember $person, string $stationId, bool $instead, DateTimeImmutable $until, User $by, Closure $check): void
    {
        $event = $person->getEvent();

        $this->changed($event, function () use ($event, $person, $stationId, $instead, $until, $by, $check): null {
            $check();
            $to = $this->station($event, $stationId);
            $own = $person->getStation();
            $left = Vec\filter_nulls([$own, $person->getAsWellStation()]);

            if (Iter\contains($left, $to) && !($instead && 2 === Iter\count($left))) {
                throw ApiException::validation([StationRules::violation('person', 'service.team_already_on', ['{station}' => $to->getName()])]);
            }

            if ($instead || null === $own) {
                foreach ($left as $station) {
                    if ($station !== $to && $station->getLead() === $person) {
                        $station->setLead(null);
                    }
                }

                $person->setStation($to);
                $person->setAsWellStation(null);
                $person->setCover(null, null, null);
            } else {
                $person->setAsWellStation($to, $until);
            }

            $person->setStationsBy($by);
            $this->auditor->record(self::TEAM_MOVED, 'StaffMember', $person->getId(), Actor::User, $by->getId(), $by->getName(), [
                'stations' => [Vec\map($left, static fn (StaffStation $one): string => $one->getName()), Vec\map(Vec\filter_nulls([$person->getStation(), $person->getAsWellStation()]), static fn (StaffStation $one): string => $one->getName())],
                'how' => [null, $instead || null === $own ? 'instead' : 'asWell'],
            ]);

            return null;
        });
    }

    /** As well ends with the shift Team added it for (sc-36034). */
    public function endAsWell(Event $event): void
    {
        $now = $this->clock->now();
        $ended = Vec\filter(
            $this->staffMemberRepository->findOnEvent($event),
            static function (StaffMember $one) use ($now): bool {
                $until = $one->getAsWellUntil();

                return null !== $one->getAsWellStation() && null !== $until && $until <= $now;
            },
        );

        if ([] === $ended) {
            return;
        }

        $this->changed($event, static function () use ($ended): null {
            foreach ($ended as $person) {
                if ($person->getAsWellStation()?->getLead() === $person) {
                    $person->getAsWellStation()?->setLead(null);
                }

                $person->setAsWellStation(null);
            }

            return null;
        });
    }

    public function lead(Event $event, string $stationId, ?StaffMember $lead, User $by): void
    {
        $this->changed($event, function () use ($event, $stationId, $lead, $by): null {
            $station = $this->station($event, $stationId);

            if (null !== $lead && $lead->getStation() !== $station && $lead->getAsWellStation() !== $station) {
                throw ApiException::validation([StationRules::violation('lead', 'stations.lead_not_on_station')]);
            }

            $this->audit(self::LEAD_SET, $station, $by, ['lead' => [$station->getLead()?->getId()->toRfc4122(), $lead?->getId()->toRfc4122()]]);
            $station->setLead($lead);

            return null;
        });
    }

    public function floorLead(Event $event, ?StaffMember $lead, User $by): void
    {
        $this->changed($event, function () use ($event, $lead, $by): null {
            $before = Iter\search($this->staffMemberRepository->findOnEvent($event), static fn (StaffMember $one): bool => $one->isFloorLead());

            if ($before === $lead) {
                return null;
            }

            $before?->setFloorLead(false);
            $this->entityManager->flush();
            $lead?->setFloorLead(true);
            $this->auditor->record(self::FLOOR_LEAD_SET, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), [
                'floorLead' => [$before?->getId()->toRfc4122(), $lead?->getId()->toRfc4122()],
            ]);

            return null;
        });
    }

    /** A place that gets its first item joins the walking order's end; one that loses its last leaves it. */
    public function dishAt(MenuCourse $course, string $item, string $placeId, User $by): void
    {
        $event = $course->getEvent();

        $this->changed($event, function () use ($event, $course, $item, $placeId, $by): bool {
            if ($this->serviceFiringRepository->anyOf($course)) {
                throw new ApiException(ErrorCode::CourseFired, 'service.course_fired');
            }

            $place = Uuid::isValid($placeId) ? $this->staffStationRepository->findOneInEvent($event, Uuid::fromString($placeId)) : null;

            if (null === $place || !$place->isPlace()) {
                throw ApiException::validation([StationRules::violation('place', 'stations.not_a_place')]);
            }

            $key = NameNormaliser::key($item);
            $courses = $this->dishedItemsReader->read($event);
            $theCourse = Iter\search($courses, static fn (array $one): bool => $one['course'] === $course);
            $onIt = null !== $theCourse && Iter\any($theCourse['items'], static fn (array $one): bool => $one['key'] === $key);

            if (!$onIt) {
                throw ApiException::validation([StationRules::violation('item', 'stations.item_not_on_course')]);
            }

            $before = DishedItemsReader::counts($courses);
            $row = $this->staffItemStationRepository->findOneOfItem($course, $key);
            $was = $row?->getStation();

            if (null === $was && StationKind::Pass === $place->getKind()) {
                return false;
            }

            if (StationKind::Pass === $place->getKind()) {
                if (null !== $row) {
                    $this->entityManager->remove($row);
                }
            } elseif (null === $row) {
                $this->entityManager->persist(new StaffItemStation($course, $key, $place));
            } else {
                $row->setStation($place);
            }

            $this->entityManager->flush();
            $after = DishedItemsReader::counts($this->dishedItemsReader->read($event));
            $places = $this->staffStationRepository->findPlaces($event);

            if (StationKind::Place === $place->getKind() && 0 === ($before[$place->getId()->toRfc4122()] ?? 0)) {
                $walked = Vec\filter($places, static fn (StaffStation $one): bool => null !== $one->getWalkPosition());
                $place->setWalkPosition([] === $walked ? 0 : 1 + (int) Math\max(Vec\map($walked, static fn (StaffStation $one): int => (int) $one->getWalkPosition())));
            }

            if (null !== $was && $was !== $place && 0 === ($after[$was->getId()->toRfc4122()] ?? 0)) {
                $was->setWalkPosition(null);
            }

            $this->auditor->record(self::ITEM_DISHED_AT, 'MenuCourse', $course->getId(), Actor::User, $by->getId(), $by->getName(), [
                'item' => [null, NameNormaliser::name($item)],
                'station' => [($was ?? Iter\first($places))?->getName(), $place->getName()],
            ]);

            return true;
        });
    }

    /** @param list<string> $order */
    public function walk(Event $event, array $order, User $by): void
    {
        $this->changed($event, function () use ($event, $order, $by): null {
            if ($this->serviceFiringRepository->anyOn($event)) {
                throw new ApiException(ErrorCode::CourseFired, 'service.course_fired');
            }

            $places = $this->staffStationRepository->findPlaces($event);
            $walk = DishedItemsReader::walk($places, DishedItemsReader::counts($this->dishedItemsReader->read($event)));
            $ids = Vec\map($walk, static fn (StaffStation $one): string => $one->getId()->toRfc4122());
            $sorted = static fn (array $list): array => Vec\sort($list);

            if (Iter\count($order) !== Iter\count($ids) || $sorted($order) !== $sorted($ids)) {
                throw ApiException::validation([StationRules::violation('order', 'stations.walk_not_the_stations')]);
            }

            foreach ($order as $position => $id) {
                $stop = Iter\search($walk, static fn (StaffStation $one): bool => $one->getId()->toRfc4122() === $id);
                $stop?->setWalkPosition($position);
            }

            $this->auditor->record(self::WALK_ORDERED, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), ['walk' => [$ids, $order]]);

            return null;
        });
    }

    private function station(Event $event, string $id): StaffStation
    {
        if (!Uuid::isValid($id)) {
            throw ApiException::notFound('access.not_found');
        }

        $uuid = Uuid::fromString($id);
        $place = $this->staffStationRepository->findOneInEvent($event, $uuid);

        if (null !== $place && $place->isPlace()) {
            return $place;
        }

        $section = $this->seatingSectionRepository->findOneInEvent($event->getId(), $uuid);

        return null === $section ? throw ApiException::notFound('access.not_found') : $this->sectionRow($event, $section);
    }

    private function sectionRow(Event $event, SeatingSection $section): StaffStation
    {
        $row = $this->staffStationRepository->findOneOfSection($section);

        if (null === $row) {
            $row = new StaffStation($event, StationKind::Section, $section->getName(), $section->getNameKey(), $section, 0);
            $this->entityManager->persist($row);
        } else {
            $row->setName($section->getName(), $section->getNameKey());
        }

        return $row;
    }

    private function refusePass(StaffStation $place): void
    {
        if (StationKind::Pass === $place->getKind()) {
            throw ApiException::validation([StationRules::violation('name', 'stations.pass_fixed')]);
        }
    }

    /**
     * Told on the roster's topic, and on the service's, where a kitchen station's screen follows who is on it (sc-4015).
     *
     * @template T
     *
     * @param callable(): T $change false when it changed nothing, so nobody is told
     *
     * @return T
     */
    private function changed(Event $event, callable $change): mixed
    {
        $done = $this->entityManager->wrapInTransaction(function () use ($event, $change): mixed {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $done = $this->finishedBriefings->keeping($event, $change);
            $this->entityManager->flush();

            return $done;
        });

        if (false !== $done) {
            $this->staffRosterPublisher->publish($event);
            $this->realtimePublisher->publish(RealtimeTopic::EventService, $event->getId()->toRfc4122(), ['type' => 'stations']);
        }

        return $done;
    }

    /** @param array<string, array{0: mixed, 1: mixed}> $changes */
    private function audit(string $action, StaffStation $station, User $by, array $changes): void
    {
        $this->auditor->record($action, 'StaffStation', $station->getId(), Actor::User, $by->getId(), $by->getName(), $changes);
    }
}
