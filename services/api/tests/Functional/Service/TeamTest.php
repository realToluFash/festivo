<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Staff\Model\StaffDetails;
use App\Domain\Staff\StaffRoster;
use App\Domain\Staff\Station\StationPlan;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\SeatingPlan;
use App\Entity\SeatingSection;
use App\Entity\ShiftAttendance;
use App\Entity\StaffJob;
use App\Entity\StaffShift;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\SectionColour;
use App\Enum\StaffAccess;
use App\Enum\StationKind;
use App\Locale\NameNormaliser;
use App\Repository\EmailAddressRepository;
use App\Repository\StaffStationRepository;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;

/** sc-36034: Team lists the sections then the kitchen, and moves someone in Here onto a station As well or Instead, within their access, at most two, refused with a 409 when beaten, ended with their shift, and audited. */
final class TeamTest extends ServiceTestCase
{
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
        $plate = Type\string()->coerce(Type\vec(Type\mixed())->coerce($tray['plates'])[0]);
        $this->post('/plates/' . $plate . '/sent-back', ['reason' => 'wrongDish']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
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

        $entries = Vec\filter(self::em()->getRepository(AuditEntry::class)->findBy([], ['occurredAt' => 'ASC']), static fn (AuditEntry $one): bool => StationPlan::TEAM_MOVED === $one->getAction());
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

    private function person(string $name, string $address, string $role, ?string $station, bool $here = true): void
    {
        $user = $this->account($address, $name);

        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $user]) as $email) {
            $email->setVerifiedAt(new DateTimeImmutable('2027-03-01T00:00:00Z'));
        }

        $event = $this->theEvent();
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $shift = self::em()->find(StaffShift::class, $this->shift->getId()) ?? self::fail('no shift');
        $entry = self::service(StaffRoster::class)->add($event, new StaffDetails($name, null, $address), $shift->getJob(), $shift, $owner, allowShared: true);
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

        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/people', ['address' => $address, 'role' => $role]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->people[$name] = $entry->getId()->toRfc4122();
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
