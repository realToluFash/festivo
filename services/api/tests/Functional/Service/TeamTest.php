<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Staff\Model\StaffDetails;
use App\Domain\Staff\StaffRoster;
use App\Domain\Staff\Station\StationPlan;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\MenuCourse;
use App\Entity\Role;
use App\Entity\SeatingPlan;
use App\Entity\SeatingSection;
use App\Entity\ShiftAttendance;
use App\Entity\StaffJob;
use App\Entity\StaffMember;
use App\Entity\StaffShift;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SectionColour;
use App\Enum\SeededRole;
use App\Enum\StaffAccess;
use App\Enum\StationKind;
use App\Locale\NameNormaliser;
use App\Repository\EmailAddressRepository;
use App\Repository\StaffStationRepository;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;

/** sc-36034: Team lists the sections then the kitchen, and moves someone in Here onto a station As well or Instead, within their access, at most two, refused with a 409 when beaten, ended with their shift, and audited. */
final class TeamTest extends ServiceTestCase
{
    use PutsPeopleOnEvents;

    private SeatingSection $sectionB;

    private StaffShift $shift;

    /** @var array<string, string> station ids by name */
    private array $stations = [];

    /** @var array<string, string> staff ids by name */
    private array $people = [];

    protected function setUp(): void
    {
        parent::setUp();
        $event = $this->theEvent();
        $plan = self::em()->find(SeatingPlan::class, $this->plan->getId()) ?? self::fail('no plan');
        $this->sectionB = new SeatingSection($plan, 'Section B', NameNormaliser::key('Section B'), SectionColour::Purple, null);
        self::em()->persist($this->sectionB);
        $this->tableIn($this->sectionB, 'Table 7');

        if (!Iter\any(self::service(StaffStationRepository::class)->findPlaces($event), static fn (StaffStation $one): bool => StationKind::Pass === $one->getKind())) {
            self::em()->persist(new StaffStation($event, StationKind::Pass, 'Pass', 'pass', null, 0));
        }

        $grill = new StaffStation($event, StationKind::Place, 'Grill', 'grill', null, 9);
        $door = new StaffStation($event, StationKind::Place, 'Door', 'door', null, 10);
        Iter\apply([$grill, $door], static fn (StaffStation $one) => self::em()->persist($one));
        $job = new StaffJob($event, 'Crew', 'crew', StaffAccess::Floor, 0);
        $this->shift = new StaffShift($job, new DateTimeImmutable('2027-03-06 18:00'), new DateTimeImmutable('2027-03-06 23:00'), 9);
        Iter\apply([$job, $this->shift], static fn (object $one) => self::em()->persist($one));
        self::em()->flush();

        $course = self::em()->find(MenuCourse::class, $this->course->getId()) ?? self::fail('no course');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(StationPlan::class)->dishAt($course, 'Plantain', $grill->getId()->toRfc4122(), $owner);

        $this->stations = [
            'Section A' => $this->section->getId()->toRfc4122(),
            'Section B' => $this->sectionB->getId()->toRfc4122(),
            'Grill' => $grill->getId()->toRfc4122(),
            'Door' => $door->getId()->toRfc4122(),
        ];

        $this->person('Bisi Ade', 'bisi@lagoslights.example', 'can_work_floor', 'Section A');
        $this->person('Kemi Obi', 'kemi@lagoslights.example', 'can_work_floor', 'Section B');
        $this->person('Tunde Ola', 'tunde@lagoslights.example', 'can_work_pass', 'Grill');
        $this->person('Funmi Eze', 'funmi@lagoslights.example', 'can_run_floor', null);
        $this->person('Ada Uche', 'ada@lagoslights.example', 'can_view', null);
        $this->person('Lola Bello', 'lola@lagoslights.example', 'can_work_floor', null, here: false);
    }

    #[Test]
    public function teamListsTheSectionsInThePlansOrderThenTheKitchenFromThePassWithWhoIsOnEach(): void
    {
        $read = $this->team();

        self::assertSame(200, $this->statusCode(), Json\encode($read));
        $places = $this->placesOf($read);
        self::assertSame(['Section A', 'Section B', 'Pass', 'Grill'], Vec\map($places, static fn (array $one): string => $one['name']), 'Door serves no tray');
        self::assertSame(['section', 'section', 'kitchen', 'kitchen'], Vec\map($places, static fn (array $one): string => $one['kind']));
        self::assertSame([['Bisi Ade'], ['Kemi Obi'], [], ['Tunde Ola']], Vec\map($places, static fn (array $one): array => Vec\map($one['people'], static fn (array $p): string => $p['name'])));
    }

    #[Test]
    public function hereOffersOnlyThoseClockedInWithTheHalvesTheirAccessWorks(): void
    {
        $here = Vec\map(
            Type\vec(Type\shape(['name' => Type\string(), 'works' => Type\vec(Type\string())], true))->coerce($this->team()['here']),
            static fn (array $one): array => [$one['name'], $one['works']],
        );

        self::assertSame([
            ['Ada Uche', []],
            ['Bisi Ade', ['section']],
            ['Funmi Eze', ['section', 'kitchen']],
            ['Kemi Obi', ['section']],
            ['Tunde Ola', ['kitchen']],
        ], $here, 'Lola has not clocked in; Can view works nowhere');
    }

    /** @return iterable<string, array{EventRole|SeededRole, list<string>}> */
    public static function theOtherLevels(): iterable
    {
        yield 'an Owner' => [SeededRole::Owner, ['section', 'kitchen']];
        yield 'an Admin' => [SeededRole::Admin, ['section', 'kitchen']];
        yield 'a Member as Lead' => [EventRole::Lead, ['section', 'kitchen']];
        yield 'Can edit' => [EventRole::CanEdit, ['section', 'kitchen']];
        yield 'Can check guests in' => [EventRole::CanCheckIn, []];
    }

    /** @param list<string> $works */
    #[Test]
    #[DataProvider('theOtherLevels')]
    public function eachOtherLevelAndMemberRoleWorksTheHalvesItsAccessOpens(EventRole|SeededRole $role, array $works): void
    {
        $this->person('Sola Ige', 'sola@lagoslights.example', $role, null);

        self::assertSame($works, $this->worksOf('Sola Ige'));
    }

    #[Test]
    public function someoneWhoJoinedWithADoorCodeWorksWhatTheirAccessOpensAndIsMoved(): void
    {
        $this->person('Yemi Ojo', 'yemi@lagoslights.example', 'can_work_floor', null, byDoorCode: true);

        self::assertSame(['section'], $this->worksOf('Yemi Ojo'), 'their entry has no contact, only the account the code signed in');
        $this->move('Yemi Ojo', 'Section B', null, []);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['Section B'], $this->stationsOf('Yemi Ojo'));
    }

    #[Test]
    public function asWellKeepsAWaitersOwnSectionAndAddsTheOtherInsteadLeavesEveryStation(): void
    {
        $this->move('Bisi Ade', 'Section B', false, ['Section A']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['Section A', 'Section B'], $this->stationsOf('Bisi Ade'));
        self::assertSame(['Bisi Ade', 'Kemi Obi'], $this->namesOn('Section B'), 'in the roster\'s order');

        $this->move('Kemi Obi', 'Section A', true, ['Section B']);
        self::assertSame(['Section A'], $this->stationsOf('Kemi Obi'));
        self::assertSame(['Bisi Ade'], $this->namesOn('Section B'));
    }

    #[Test]
    public function aDisherTakesAStationAsWellOrInstead(): void
    {
        $this->move('Tunde Ola', $this->passId(), false, ['Grill']);
        self::assertSame(['Grill', 'Pass'], $this->stationsOf('Tunde Ola'));

        $this->move('Funmi Eze', 'Grill', null, []);
        $this->move('Tunde Ola', 'Grill', true, ['Grill', $this->passId()]);
        self::assertSame(['Grill'], $this->stationsOf('Tunde Ola'), 'Instead back to one station undoes As well');
    }

    #[Test]
    public function insteadOntoTheirOwnOfTwoKeepsTheLeadThereAndEndsItOnTheOther(): void
    {
        $this->move('Tunde Ola', $this->passId(), false, ['Grill']);
        $tunde = self::em()->find(StaffMember::class, $this->people['Tunde Ola']) ?? self::fail('no Tunde');
        $grill = self::em()->find(StaffStation::class, $this->stations['Grill']) ?? self::fail('no Grill');
        $pass = self::em()->find(StaffStation::class, $this->passId()) ?? self::fail('no Pass');
        $grill->setLead($tunde);
        $pass->setLead($tunde);
        self::em()->flush();

        $this->move('Tunde Ola', 'Grill', true, ['Grill', $this->passId()]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();
        self::assertSame($this->people['Tunde Ola'], self::em()->find(StaffStation::class, $this->stations['Grill'])?->getLead()?->getId()->toRfc4122(), 'he never left the Grill');
        self::assertNull(self::em()->find(StaffStation::class, $this->passId())?->getLead(), 'he left the Pass');
    }

    #[Test]
    public function asWellIsChosenUnlessInsteadIsAndSomeoneOnNoStationIsPutOnIt(): void
    {
        $this->move('Funmi Eze', 'Section B', null, []);
        self::assertSame(['Section B'], $this->stationsOf('Funmi Eze'));

        $this->move('Funmi Eze', 'Grill', null, ['Section B']);
        self::assertSame(['Section B', 'Grill'], $this->stationsOf('Funmi Eze'), 'left out, the move is As well');
    }

    #[Test]
    public function someoneOnTwoStationsIsMovedInsteadOnly(): void
    {
        $this->move('Funmi Eze', 'Section A', null, []);
        $this->move('Funmi Eze', 'Section B', false, ['Section A']);

        $this->move('Funmi Eze', 'Grill', false, ['Section A', 'Section B']);
        self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['Section A', 'Section B'], $this->stationsOf('Funmi Eze'));

        $this->move('Funmi Eze', 'Grill', true, ['Section A', 'Section B']);
        self::assertSame(['Grill'], $this->stationsOf('Funmi Eze'));
    }

    #[Test]
    public function eachLevelIsOfferedOnlyTheStationsItWorksAndAnotherIsRefusedWith422(): void
    {
        foreach ([['Bisi Ade', 'Grill', ['Section A']], ['Tunde Ola', 'Section B', ['Grill']], ['Ada Uche', 'Section B', []]] as [$name, $station, $seen]) {
            $this->move($name, $station, false, $seen);
            $this->assertRefused(422, 'https://soirely.com/errors/station_not_worked');
        }

        self::assertSame(['Section A'], $this->stationsOf('Bisi Ade'), 'nothing changed');
        $this->move('Lola Bello', 'Section B', null, []);
        self::assertSame(422, $this->statusCode(), 'not clocked in');
        $this->move('Bisi Ade', 'Door', false, ['Section A']);
        self::assertSame(422, $this->statusCode(), 'a place that serves no tray');
    }

    #[Test]
    public function aMoveMadeOnAViewThatNoLongerShowsWhereThePersonIsIsRefusedWith409NamingWhoMovedThem(): void
    {
        $this->move('Bisi Ade', 'Section B', true, ['Section A']);
        $body = $this->move('Bisi Ade', 'Section B', false, ['Section A']);

        $this->assertRefused(409, 'https://soirely.com/errors/team_moved');
        self::assertSame('Ifeoma Nduka', Type\shape(['name' => Type\string()], true)->coerce($body['movedBy'])['name']);
        self::assertSame(['Section B'], Vec\map(Type\vec(Type\shape(['name' => Type\string()], true))->coerce($body['stations']), static fn (array $one): string => $one['name']));
    }

    #[Test]
    public function asWellEndsWithTheShiftItWasAddedFor(): void
    {
        $this->move('Bisi Ade', 'Section B', false, ['Section A']);
        self::mockTime(new DateTimeImmutable('2027-03-06T22:00:01Z'));

        self::assertSame(['Section A'], $this->stationsOf('Bisi Ade', $this->teamAfterTheShift()));
    }

    #[Test]
    public function aTrayAWaiterStartedStaysTheirsToFinishAtItsTableAfterInsteadTakesThemOffItsSection(): void
    {
        $this->arrive(...self::GUESTS);
        $this->fire();
        $bisi = self::em()->getRepository(User::class)->findOneBy(['name' => 'Bisi Ade']) ?? self::fail('no Bisi');
        $this->caller = $bisi;
        $tray = $this->startTray();

        $this->caller = $this->owner;
        $this->move('Kemi Obi', 'Section A', true, ['Section B']);
        $this->move('Bisi Ade', 'Section B', true, ['Section A']);
        self::assertSame(['Kemi Obi'], $this->namesOn('Section A'));
        self::assertNull(Type\shape(['tray' => Type\nullable(Type\mixed_dict())], true)->coerce(Iter\search(Type\vec(Type\mixed_dict())->coerce($this->team()['here']), static fn (array $one): bool => 'Kemi Obi' === $one['name']))['tray']);
        self::assertSame(['table' => 'Table 1'], Type\shape(['tray' => Type\mixed_dict()], true)->coerce(Iter\search(Type\vec(Type\mixed_dict())->coerce($this->team()['here']), static fn (array $one): bool => 'Bisi Ade' === $one['name']))['tray']);

        $this->caller = $bisi;
        $this->toTheTable($tray);
        $this->post('/trays/' . Type\string()->coerce($tray['id']) . '/all-served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $plate = Type\string()->coerce(Type\vec(Type\mixed())->coerce($tray['plates'])[0]);
        $this->post('/plates/' . $plate . '/sent-back', ['reason' => 'wrongDish']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->caller = $this->user('Kemi Obi');
        self::assertSame($plate, Type\vec(Type\mixed())->coerce($this->startTray()['plates'])[0], 'owed to the table, it goes First on the next tray there, carried by whoever is on its section');
    }

    #[Test]
    public function aStartedTrayIsGivenOnByTheLeadOncePausedAfterInsteadAndItsFirstWaitersNextTapIsRefused(): void
    {
        $this->arrive(...self::GUESTS);
        $this->fire();
        $bisi = $this->user('Bisi Ade');
        $this->caller = $bisi;
        $tray = $this->startTray();
        $id = Type\string()->coerce($tray['id']);

        $this->caller = $this->owner;
        $this->move('Kemi Obi', 'Section A', true, ['Section B']);
        $this->move('Bisi Ade', 'Section B', true, ['Section A']);
        $this->post('/trays/' . $id . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $kemi = $this->user('Kemi Obi');
        $this->raw('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/trays/' . $id . '/give', ['to' => $kemi->getId()->toRfc4122(), 'waiter' => $bisi->getId()->toRfc4122()]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->caller = $bisi;
        $mark = self::marksOf($tray)[0];
        $this->put('/trays/' . $id . '/marks', ['plateId' => $mark['plateId'], 'item' => $mark['item'], 'mark' => 'on']);
        $this->assertRefused(409, 'https://soirely.com/errors/tray_given');

        $this->caller = $kemi;
        $this->put('/trays/' . $id . '/marks', ['plateId' => $mark['plateId'], 'item' => $mark['item'], 'mark' => 'on']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function aMoveLeavingAStationWithNobodyRaisesItsAlertAtOnce(): void
    {
        $this->arrive(...self::GUESTS);
        $this->fire();
        self::assertSame([[], []], [$this->alertsOf('nobody'), $this->alertsOf('stationNobody')]);

        $this->move('Bisi Ade', 'Section B', true, ['Section A']);
        self::assertSame(['Section A'], Vec\map($this->alertsOf('nobody'), static fn (array $one): mixed => Type\mixed_dict()->coerce($one['section'])['name']));

        $this->move('Tunde Ola', $this->passId(), true, ['Grill']);
        self::assertSame(['Grill'], Vec\map($this->alertsOf('stationNobody'), static fn (array $one): mixed => Type\mixed_dict()->coerce($one['station'])['name']));
    }

    #[Test]
    public function floorMarksTheSectionAsWellAddedSoNextPutsTheirOwnFirstOnATie(): void
    {
        $this->move('Bisi Ade', 'Section B', false, ['Section A']);
        $this->caller = self::em()->getRepository(User::class)->findOneBy(['name' => 'Bisi Ade']) ?? self::fail('no Bisi');

        $floor = $this->raw('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/floor');
        self::assertSame(200, $this->statusCode(), Json\encode($floor));
        self::assertSame([['Section A', false], ['Section B', true]], Vec\map(
            Type\vec(Type\shape(['name' => Type\string(), 'asWell' => Type\bool()], true))->coerce($floor['yours']),
            static fn (array $one): array => [$one['name'], $one['asWell']],
        ));
    }

    #[Test]
    public function eachMoveIsAuditedWithTheLeadThePersonTheStationsAndHow(): void
    {
        $this->move('Bisi Ade', 'Section B', false, ['Section A']);
        $this->move('Kemi Obi', 'Section A', true, ['Section B']);

        $entries = Vec\filter(self::em()->getRepository(AuditEntry::class)->findBy([], ['occurredAt' => 'ASC', 'id' => 'ASC']), static fn (AuditEntry $one): bool => StationPlan::TEAM_MOVED === $one->getAction());
        self::assertSame([
            ['stations' => [['Section A'], ['Section A', 'Section B']], 'how' => [null, 'asWell']],
            ['stations' => [['Section B'], ['Section A']], 'how' => [null, 'instead']],
        ], Vec\map($entries, static fn (AuditEntry $one): array => $one->getChanges()));
        self::assertSame(['Ifeoma Nduka', 'Ifeoma Nduka'], Vec\map($entries, static fn (AuditEntry $one): ?string => $one->getActorLabel()));
    }

    #[Test]
    public function withoutServiceManageTeamIsRefusedWith403AndAnotherOrganisationsEventWith404(): void
    {
        $this->caller = self::em()->getRepository(User::class)->findOneBy(['name' => 'Bisi Ade']) ?? self::fail('no Bisi');
        $this->team();
        self::assertSame(403, $this->statusCode());
        $this->move('Kemi Obi', 'Section A', true, ['Section B']);
        self::assertSame(403, $this->statusCode());

        $this->caller = $this->account('stranger@elsewhere.example', 'Sade Stranger');
        self::service(OrganisationFounder::class)->found($this->caller, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->team();
        self::assertSame(404, $this->statusCode());
    }

    private function person(string $name, string $address, string|EventRole|SeededRole $role, ?string $station, bool $here = true, bool $byDoorCode = false): void
    {
        $user = $this->account($address, $name);

        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $user]) as $email) {
            $email->setVerifiedAt(new DateTimeImmutable('2027-03-01T00:00:00Z'));
        }

        $event = $this->theEvent();
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $shift = self::em()->find(StaffShift::class, $this->shift->getId()) ?? self::fail('no shift');
        $entry = self::service(StaffRoster::class)->add($event, new StaffDetails($name, null, $byDoorCode ? null : $address), $shift->getJob(), $shift, $owner, allowShared: true);

        if ($byDoorCode) {
            $entry->linkAccount($user);
        }
        self::em()->flush();

        if (null !== $station) {
            self::service(StationPlan::class)->place($entry, $this->stations[$station], $owner);
        }

        if ($here) {
            $attendance = new ShiftAttendance($shift, $entry);
            $attendance->clockIn(new DateTimeImmutable('2027-03-06T17:05:00Z'));
            self::em()->persist($attendance);
            self::em()->flush();
        }

        if ($role instanceof SeededRole || EventRole::Lead === $role) {
            $organisation = $event->getOrganisation();
            $seededAs = $role instanceof SeededRole ? $role : SeededRole::Member;
            $seeded = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => $seededAs]) ?? self::fail('no ' . $seededAs->value);
            self::em()->persist(new Membership($organisation, $user, $seeded, MembershipStatus::Active, new DateTimeImmutable('2027-03-01T00:00:00Z')));
            self::em()->flush();

            if ($role instanceof EventRole) {
                self::onEvent($user, $this->event->getId()->toRfc4122(), $role);
            }
        } else {
            $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/people', ['address' => $address, 'role' => $role instanceof EventRole ? $role->value : $role]);
            self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        }
        $this->people[$name] = $entry->getId()->toRfc4122();
    }

    private function user(string $name): User
    {
        return self::em()->getRepository(User::class)->findOneBy(['name' => $name]) ?? self::fail('no ' . $name);
    }

    /** @return list<array<array-key, mixed>> How it's going's alerts of one kind (sc-34107) */
    private function alertsOf(string $kind): array
    {
        $body = $this->raw('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/how-its-going');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Vec\filter(Type\vec(Type\mixed_dict())->coerce($body['alerts']), static fn (array $one): bool => $one['kind'] === $kind);
    }

    /** @return list<string> */
    private function worksOf(string $name): array
    {
        $here = Type\vec(Type\shape(['name' => Type\string(), 'works' => Type\vec(Type\string())], true))->coerce($this->team()['here']);

        return (Iter\search($here, static fn (array $p): bool => $p['name'] === $name) ?? self::fail('no ' . $name))['works'];
    }

    private function theEvent(): Event
    {
        return self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
    }

    private function passId(): string
    {
        return (Iter\search(self::service(StaffStationRepository::class)->findPlaces($this->theEvent()), static fn (StaffStation $one): bool => StationKind::Pass === $one->getKind()) ?? self::fail('no pass'))->getId()->toRfc4122();
    }

    /** @return array<array-key, mixed> */
    private function team(): array
    {
        return $this->raw('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/team');
    }

    /** @return array<array-key, mixed> */
    private function teamAfterTheShift(): array
    {
        self::em()->clear();

        return $this->team();
    }

    /**
     * @param list<string> $seen station names, or ids
     *
     * @return array<array-key, mixed>
     */
    private function move(string $name, string $station, ?bool $instead, array $seen): array
    {
        $id = fn (string $one): string => $this->stations[$one] ?? $one;
        $body = ['person' => $this->people[$name], 'station' => $id($station), 'seen' => Vec\map($seen, $id)];

        return $this->raw('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/team/moves', null === $instead ? $body : [...$body, 'instead' => $instead]);
    }

    /** @return list<array{name: string, kind: string, people: list<array{name: string, ...}>, ...}> */
    private function placesOf(array $read): array
    {
        return Type\vec(Type\shape(['name' => Type\string(), 'kind' => Type\string(), 'people' => Type\vec(Type\shape(['name' => Type\string()], true))], true))->coerce($read['places']);
    }

    /** @return list<string> */
    private function namesOn(string $place): array
    {
        $one = Iter\search($this->placesOf($this->team()), static fn (array $p): bool => $p['name'] === $place) ?? self::fail('no ' . $place);

        return Vec\map($one['people'], static fn (array $p): string => $p['name']);
    }

    /**
     * @param array<array-key, mixed>|null $read
     *
     * @return list<string>
     */
    private function stationsOf(string $name, ?array $read = null): array
    {
        $here = Type\vec(Type\shape(['name' => Type\string(), 'stations' => Type\vec(Type\shape(['name' => Type\string()], true))], true))->coerce(($read ?? $this->team())['here']);
        $one = Iter\search($here, static fn (array $p): bool => $p['name'] === $name) ?? self::fail('no ' . $name);

        return Vec\map($one['stations'], static fn (array $s): string => $s['name']);
    }
}
