<?php

declare(strict_types=1);

namespace App\Domain\Staff\Http;

use App\Domain\Staff\Briefing\BriefingTracker;
use App\Domain\Staff\Link\Text\StaffLinkTextStates;
use App\Domain\Staff\Link\Text\StaffTextStops;
use App\Domain\Staff\RosterOrder;
use App\Domain\Staff\ShiftClock;
use App\Domain\Staff\ShiftNotice\ShiftNoticeStates;
use App\Domain\Staff\Station\StationSerialiser;
use App\Entity\Event;
use App\Entity\ShiftAbsence;
use App\Entity\StaffJob;
use App\Entity\StaffMember;
use App\Entity\StaffShift;
use App\Enum\ShiftNoticeRoute;
use App\Enum\StaffLinkStatus;
use App\Repository\ShiftAbsenceRepository;
use App\Repository\StaffJobRepository;
use App\Repository\StaffMemberRepository;
use App\Repository\StaffShiftRepository;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Vec;

/** `link` is how far the person's own link got (sc-3912), or `no_mobile` or `erased` when none can be given; `linkBy` and `linkAt` say who moved it and when, and `linkVia` is `text` when a text of the link made it Link sent. `briefing` is where their briefing stands (sc-3917), and `briefingCopy` the last copy of their link from it. `linkText` is their last text of the link still sending or waiting (`sending`, `held`, or `waits` with `until`, their time, and `briefing` when it carries their briefing, sc-95657), `linkTextNotDeliveredAt` when one was not delivered while nothing has moved the row since, and `textsStopped` whether their number stopped the organisation's texts (sc-77904). `notice` is where their change notice stands (sc-4333, sc-96965), null before their briefing went or while nothing has reached them, `noticeReach` how one reaches them (`push`, `text`, `stopped` or `none`), and `inApp` whether push can. Every time is the instant, with the event's offset.
 *
 * @phpstan-import-type Known from ShiftNoticeStates
 */
final readonly class StaffSerialiser
{
    public function __construct(
        private StaffMemberRepository $staffMemberRepository,
        private StaffJobRepository $staffJobRepository,
        private StaffShiftRepository $staffShiftRepository,
        private StationSerialiser $stationSerialiser,
        private BriefingTracker $briefingTracker,
        private ShiftNoticeStates $shiftNoticeStates,
        private ShiftAbsenceRepository $shiftAbsenceRepository,
        private StaffLinkTextStates $staffLinkTextStates,
        private StaffTextStops $staffTextStops,
    ) {
    }

    /** @return array{staff: list<array<string, mixed>>, jobs: list<array<string, mixed>>, shifts: list<array<string, mixed>>, stations: array<string, mixed>, rules: ?string, erased: bool} `erased` once the retention run took who worked it (sc-206777): the jobs, shifts and stations stay, and their empty places say nothing */
    public function list(Event $event): array
    {
        $shifts = $this->staffShiftRepository->findOnEvent($event);
        $theirs = [];

        foreach ($shifts as $shift) {
            foreach ($shift->getPeople() as $person) {
                $theirs[$person->getId()->toRfc4122()][] = $shift;
            }
        }

        $staff = RosterOrder::sort($this->staffMemberRepository->findOnEvent($event), $theirs);
        $tables = $this->stationSerialiser->tables($event);
        $floorLead = $this->staffMemberRepository->findOneBy(['event' => $event, 'floorLead' => true]);
        $notices = $this->shiftNoticeStates->ofEvent($event);
        $absent = self::marks($this->shiftAbsenceRepository->findOnEvent($event));
        $texts = ['states' => $this->staffLinkTextStates->ofEvent($event), 'stopped' => $this->staffTextStops->among($event, $staff)];

        return [
            'staff' => Vec\map($staff, fn (StaffMember $entry): array => $this->entry($entry, $theirs[$entry->getId()->toRfc4122()] ?? [], $tables, $floorLead, $notices, $absent, $texts)),
            'jobs' => Vec\map($this->staffJobRepository->findOnEvent($event), self::job(...)),
            'shifts' => Vec\map($shifts, static fn (StaffShift $shift): array => self::shift($shift, $absent)),
            'stations' => $this->stationSerialiser->stations($event, $staff),
            'rules' => $event->getStaffRules(),
            'erased' => $event->isStaffingErased(),
        ];
    }

    /**
     * @param ?list<StaffShift>                                                                                                                                                                                                $shifts    the person's shifts by start, read when null
     * @param ?array<string, list<array{id: string, name: string}>>                                                                                                                                                            $tables    each seating section's tables, read when null
     * @param ?StaffMember                                                                                                                                                                                                     $floorLead the event's floor lead, read when null
     * @param ?Known                                                                                                                                                                                                           $notices   the event's change notices, read when null
     * @param ?array<string, true>                                                                                                                                                                                             $absent    the places marked Can't make it, by shift and person, read when null
     * @param ?array{states: array<string, array{text: ?array{state: string, until: ?string, briefing: bool}, notDeliveredAt: ?DateTimeImmutable, reason: ?string, sentAt: ?DateTimeImmutable}>, stopped: array<string, true>} $texts     the event's link texts, read when null
     *
     * @return array<string, mixed>
     */
    public function entry(StaffMember $entry, ?array $shifts = null, ?array $tables = null, ?StaffMember $floorLead = null, ?array $notices = null, ?array $absent = null, ?array $texts = null): array
    {
        $texts ??= ['states' => $this->staffLinkTextStates->ofEvent($entry->getEvent()), 'stopped' => $this->staffTextStops->among($entry->getEvent(), [$entry])];
        $absent ??= self::marks($this->shiftAbsenceRepository->findOfPerson($entry));
        $person = $entry->getId()->toRfc4122();
        $event = $entry->getEvent();
        $job = $entry->getJob();
        $shifts ??= $this->staffShiftRepository->findOfPerson($entry);
        $zone = new DateTimeZone($event->getTimeZone());
        $copyAt = $entry->getBriefCopyAt();

        return [
            'id' => $entry->getId()->toRfc4122(),
            'fullName' => $entry->getFullName(),
            'mobile' => $entry->getMobile(),
            'email' => $entry->getEmail(),
            'job' => null === $job ? null : ['id' => $job->getId()->toRfc4122(), 'name' => $job->getName()],
            ...$this->stationSerialiser->person($entry, $tables),
            'shifts' => Vec\map(
                $shifts,
                static fn (StaffShift $shift): array => [
                    'id' => $shift->getId()->toRfc4122(),
                    'startsAt' => ShiftClock::instant($shift->getStartsAt(), $event)->format(\DATE_ATOM),
                    'endsAt' => ShiftClock::instant($shift->getEndsAt(), $event)->format(\DATE_ATOM),
                    'cantMakeIt' => isset($absent[self::place($shift->getId()->toRfc4122(), $person)]),
                ],
            ),
            'link' => match (true) {
                null !== $entry->getContactsErasedAt() => 'erased',
                null === $entry->getMobile() => 'no_mobile',
                default => $entry->getLinkStatus()->value,
            },
            'linkBy' => $entry->getLinkBy()?->getName(),
            'linkAt' => $entry->getLinkAt()?->setTimezone($zone)->format(\DATE_ATOM),
            ...$this->text($entry, $texts, $zone),
            'briefing' => $this->briefingTracker->stateOf($entry, $shifts, $floorLead),
            'briefingCopy' => null === $copyAt ? null : [
                'by' => $entry->getBriefCopyBy()?->getName(),
                'at' => $copyAt->setTimezone($zone)->format(\DATE_ATOM),
                'marked' => $entry->isBriefCopyMarked(),
            ],
            'contactsErased' => null !== $entry->getContactsErasedAt(),
            'notice' => $this->shiftNoticeStates->of($entry, $shifts, $notices ??= $this->shiftNoticeStates->ofEvent($event)),
            'inApp' => ShiftNoticeRoute::Push === $this->shiftNoticeStates->route($entry, $notices),
            'noticeReach' => $this->shiftNoticeStates->route($entry, $notices)->value,
        ];
    }

    /**
     * @param array{states: array<string, array{text: ?array{state: string, until: ?string, briefing: bool}, notDeliveredAt: ?DateTimeImmutable, reason: ?string, sentAt: ?DateTimeImmutable}>, stopped: array<string, true>} $texts
     *
     * @return array{linkVia: ?string, linkText: ?array{state: string, until: ?string, briefing: bool}, linkTextNotDeliveredAt: ?string, linkTextNotDeliveredReason: ?string, textsStopped: bool}
     */
    private function text(StaffMember $entry, array $texts, DateTimeZone $zone): array
    {
        $id = $entry->getId()->toRfc4122();
        $state = $texts['states'][$id] ?? null;
        $failedAt = $state['notDeliveredAt'] ?? null;
        $linkAt = $entry->getLinkAt();
        $movedSince = null !== $failedAt && null !== $linkAt && $linkAt > $failedAt;
        $sentAt = $state['sentAt'] ?? null;
        $texted = StaffLinkStatus::Sent === $entry->getLinkStatus() && null !== $sentAt && $linkAt?->getTimestamp() === $sentAt->getTimestamp();

        return [
            'linkVia' => $texted ? 'text' : null,
            'linkText' => $state['text'] ?? null,
            'linkTextNotDeliveredAt' => null === $failedAt || $movedSince ? null : $failedAt->setTimezone($zone)->format(\DATE_ATOM),
            'linkTextNotDeliveredReason' => null === $failedAt || $movedSince ? null : $state['reason'] ?? null,
            'textsStopped' => isset($texts['stopped'][$id]),
        ];
    }

    /** @return array<string, mixed> */
    private static function job(StaffJob $job): array
    {
        return [
            'id' => $job->getId()->toRfc4122(),
            'name' => $job->getName(),
            'access' => $job->getAccess()->value,
        ];
    }

    /**
     * @param array<string, true> $absent
     *
     * @return array<string, mixed> `cantMakeIt` the people on it who marked it Can't make it (sc-112434), who stay in `people`
     */
    private static function shift(StaffShift $shift, array $absent): array
    {
        $event = $shift->getJob()->getEvent();
        $id = $shift->getId()->toRfc4122();
        $people = Vec\map($shift->getPeople(), static fn (StaffMember $person): string => $person->getId()->toRfc4122());

        return [
            'id' => $shift->getId()->toRfc4122(),
            'job' => $shift->getJob()->getId()->toRfc4122(),
            'startsAt' => ShiftClock::instant($shift->getStartsAt(), $event)->format(\DATE_ATOM),
            'endsAt' => ShiftClock::instant($shift->getEndsAt(), $event)->format(\DATE_ATOM),
            'needed' => $shift->getNeeded(),
            'people' => $people,
            'cantMakeIt' => Vec\filter($people, static fn (string $person): bool => isset($absent[self::place($id, $person)])),
        ];
    }

    /**
     * @param list<ShiftAbsence> $marks
     *
     * @return array<string, true>
     */
    private static function marks(array $marks): array
    {
        $absent = [];

        foreach ($marks as $mark) {
            $absent[self::place($mark->getShift()->getId()->toRfc4122(), $mark->getStaffMember()->getId()->toRfc4122())] = true;
        }

        return $absent;
    }

    private static function place(string $shift, string $person): string
    {
        return $shift . ':' . $person;
    }
}
