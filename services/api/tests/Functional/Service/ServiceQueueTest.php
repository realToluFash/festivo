<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Organisation\AuditLog\AuditEntryView;
use App\Domain\Seating\SeatingPlanEditor;
use App\Domain\Service\ServiceQueues;
use App\Domain\Staff\Model\StaffDetails;
use App\Domain\Staff\StaffRoster;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\SeatingPlan;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingSection;
use App\Entity\SeatingTable;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\SectionColour;
use App\Enum\StationKind;
use App\Http\EntityTag;
use App\Locale\NameNormaliser;
use App\Repository\EmailAddressRepository;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;

/** sc-36033: each section's queue, its starting order, the lead's moves and Build the queue, tables joining and leaving, the audit, and who may change it. */
final class ServiceQueueTest extends ServiceTestCase
{
    private SeatingTable $table2;

    private SeatingTable $table10;

    protected function setUp(): void
    {
        parent::setUp();
        $this->table10 = $this->tableIn($this->section, 'Table 10');
        $this->table2 = $this->tableIn($this->section, 'Table 2');
        self::em()->flush();
    }

    #[Test]
    public function aQueueStartsWithTablesInNameOrderNumbersByValueThenRowsThenBlocksOfSingleSeats(): void
    {
        $plan = self::em()->find(SeatingPlan::class, $this->plan->getId()) ?? self::fail('no plan');
        $section = self::em()->find(SeatingSection::class, $this->section->getId()) ?? self::fail('no section');
        $row = new SeatingRow($plan, 'Row A', NameNormaliser::key('Row A'), 100, 100, null);
        $row->setSection($section);
        self::em()->persist($row);

        foreach (Vec\range(1, 11) as $n) {
            $seat = new SeatingSeat($plan, 'S' . $n, NameNormaliser::key('S' . $n), 100, 100, null);
            $seat->setSection($section);
            self::em()->persist($seat);
        }

        self::em()->flush();
        $sectionId = $this->section->getId()->toRfc4122();

        self::assertSame(
            ['Table 1', 'Table 2', 'Table 10', 'Row A', 'block:' . $sectionId . ':1', 'block:' . $sectionId . ':2'],
            $this->namesOf($this->places()),
        );
    }

    #[Test]
    public function bringForwardMoveUpAndMoveDownMoveOneTableEachInTheMiddleAndAtBothEnds(): void
    {
        self::assertSame(['Table 1', 'Table 2', 'Table 10'], $this->names());

        self::assertSame(1, $this->move($this->table10, 'forward')['version']);
        self::assertSame(['Table 10', 'Table 1', 'Table 2'], $this->names());

        $this->move($this->table1(), 'down');
        self::assertSame(['Table 10', 'Table 2', 'Table 1'], $this->names());

        $this->move($this->table2, 'up');
        self::assertSame(['Table 2', 'Table 10', 'Table 1'], $this->names());

        self::assertSame(4, $this->move($this->table1(), 'up')['version']);
        self::assertSame(['Table 2', 'Table 1', 'Table 10'], $this->names());
    }

    #[Test]
    public function aMoveAnotherLeadAlreadyMadeChangesNothingAndAnswersTheQueue(): void
    {
        foreach ([[$this->table1(), 'forward'], [$this->table1(), 'up'], [$this->table10, 'down']] as [$table, $move]) {
            $body = $this->move($table, $move);
            self::assertSame(['Table 1', 'Table 2', 'Table 10'], $this->namesOf(Type\vec(Type\string())->coerce($body['places'])));
            self::assertSame([0, null], [$body['version'], $body['changed']]);
        }

        self::assertSame([], $this->audited());
    }

    #[Test]
    public function buildTheQueueSavesTheWholeOrderAtOnceAndNamesWhoChangedIt(): void
    {
        $body = $this->build([$this->table10, $this->table2, $this->table1()], '"0"');

        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertSame(['Table 10', 'Table 2', 'Table 1'], $this->names());
        self::assertSame([1, 'Ifeoma Nduka'], [$body['version'], Type\shape(['by' => Type\shape(['name' => Type\string()], true)], true)->coerce($body['changed'])['by']['name']]);
    }

    #[Test]
    public function aSaveBuiltBeforeAnotherLeadsChangeIsRefusedWith412AndTheQueueAsItIsNow(): void
    {
        $this->move($this->table10, 'forward');

        $body = $this->build([$this->table2, $this->table1(), $this->table10], '"0"');

        $this->assertRefused(412, 'https://soirely.com/errors/precondition_failed');
        self::assertSame('Ifeoma Nduka', $body['changedBy']);
        self::assertSame(['Table 10', 'Table 1', 'Table 2'], $this->namesOf(Type\vec(Type\string())->coerce(Type\mixed_dict()->coerce($body['queue'])['places'])));
        self::assertSame(['Table 10', 'Table 1', 'Table 2'], $this->names(), 'unchanged');

        $this->build([$this->table2, $this->table1(), $this->table10]);
        self::assertSame(428, $this->statusCode(), 'a save names its version');
    }

    #[Test]
    public function aSaveThatDoesNotNameEachTableOnceIsRefusedWith422(): void
    {
        $this->plan = self::em()->find(SeatingPlan::class, $this->plan->getId()) ?? self::fail('no plan');
        $other = new SeatingSection($this->plan, 'Section B', NameNormaliser::key('Section B'), SectionColour::Purple, null);
        self::em()->persist($other);
        $elsewhere = $this->tableIn($other, 'Table 7');
        self::em()->flush();

        foreach ([
            'one missing' => [self::keyOf($this->table1()), self::keyOf($this->table2)],
            'one twice' => [self::keyOf($this->table1()), self::keyOf($this->table2), self::keyOf($this->table2)],
            'one from another section' => [self::keyOf($this->table1()), self::keyOf($this->table2), self::keyOf($this->table10), self::keyOf($elsewhere)],
            'one that does not exist' => [self::keyOf($this->table1()), self::keyOf($this->table2), 'table:0196a4d8-0000-7000-8000-000000000000'],
        ] as $case => $places) {
            $this->as('PUT', $this->queuePath(), ['places' => $places], ['HTTP_IF_MATCH' => '"0"']);
            self::assertSame(422, $this->statusCode(), $case);
        }

        $this->as('POST', $this->queuePath() . '/moves', ['table' => self::keyOf($elsewhere), 'move' => 'forward']);
        self::assertSame(422, $this->statusCode(), 'a move names a table in the section');
        self::assertSame(['Table 1', 'Table 2', 'Table 10'], $this->names());
    }

    #[Test]
    public function aTableJoiningASectionGoesToTheEndAndOneLeavingClosesItUp(): void
    {
        $this->move($this->table10, 'forward');
        $this->plan = self::em()->find(SeatingPlan::class, $this->plan->getId()) ?? self::fail('no plan');
        $other = new SeatingSection($this->plan, 'Section B', NameNormaliser::key('Section B'), SectionColour::Purple, null);
        self::em()->persist($other);
        $table3 = $this->tableIn($other, 'Table 3');
        self::em()->flush();

        $this->moveTo($table3, $this->section);
        self::assertSame(['Table 10', 'Table 1', 'Table 2', 'Table 3'], $this->names());

        $this->moveTo($this->table1(), $other);
        self::assertSame(['Table 10', 'Table 2', 'Table 3'], $this->names());
        self::assertSame(1, $this->queueOf()['version'], 'not a lead’s change');
    }

    #[Test]
    public function aTableAddedToAQueueNobodyHasChangedStillGoesToTheEnd(): void
    {
        $this->plan = self::em()->find(SeatingPlan::class, $this->plan->getId()) ?? self::fail('no plan');
        $other = new SeatingSection($this->plan, 'Section B', NameNormaliser::key('Section B'), SectionColour::Purple, null);
        self::em()->persist($other);
        $table3 = $this->tableIn($other, 'Table 3');
        self::em()->flush();

        $this->moveTo($table3, $this->section);

        self::assertSame(['Table 1', 'Table 2', 'Table 10', 'Table 3'], $this->names());
    }

    #[Test]
    public function aRowJoiningASectionGoesToTheEndAfterALaterNamedRow(): void
    {
        $this->plan = self::em()->find(SeatingPlan::class, $this->plan->getId()) ?? self::fail('no plan');
        $section = self::em()->find(SeatingSection::class, $this->section->getId()) ?? self::fail('no section');
        $rowB = new SeatingRow($this->plan, 'Row B', NameNormaliser::key('Row B'), 100, 100, null);
        $rowB->setSection($section);
        self::em()->persist($rowB);
        $rowA = new SeatingRow($this->plan, 'Row A', NameNormaliser::key('Row A'), 100, 100, null);
        self::em()->persist($rowA);
        self::em()->flush();

        $this->moveRowTo($rowA, $section);

        self::assertSame(['Table 1', 'Table 2', 'Table 10', 'Row B', 'Row A'], $this->names());
    }

    #[Test]
    public function singleSeatsThatJoinedASectionStayAheadOfATableThatJoinsAfterThem(): void
    {
        $this->plan = self::em()->find(SeatingPlan::class, $this->plan->getId()) ?? self::fail('no plan');
        $other = new SeatingSection($this->plan, 'Section B', NameNormaliser::key('Section B'), SectionColour::Purple, null);
        self::em()->persist($other);
        $table3 = $this->tableIn($other, 'Table 3');
        $seat = new SeatingSeat($this->plan, 'S1', NameNormaliser::key('S1'), 100, 100, null);
        self::em()->persist($seat);
        self::em()->flush();
        $block = 'block:' . $this->section->getId()->toRfc4122() . ':1';

        $this->moveSeatTo($seat, $this->section);
        self::assertSame(['Table 1', 'Table 2', 'Table 10', $block], $this->names());

        $this->moveTo($table3, $this->section);
        self::assertSame(['Table 1', 'Table 2', 'Table 10', $block, 'Table 3'], $this->names());
    }

    #[Test]
    public function theQueueHoldsIntoTheNextCourseAndEveryPlaceCarriesWhatNextIsReadFrom(): void
    {
        $this->move($this->table10, 'forward');
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();

        $places = Type\vec(Type\mixed_dict())->coerce($this->board()['places']);
        $table1 = Iter\search($places, fn (array $one): bool => $one['key'] === $this->tableKey()) ?? self::fail('no Table 1');
        self::assertSame([2, 0, false, []], [$table1['toServe'], $table1['owed'], $table1['served'], $table1['trays']]);

        $tray = $this->startTray();
        $this->toTheTable($tray);
        $this->post('/trays/' . Type\string()->coerce($tray['id']) . '/all-served');

        $places = Type\vec(Type\mixed_dict())->coerce($this->board()['places']);
        $table1 = Iter\search($places, fn (array $one): bool => $one['key'] === $this->tableKey()) ?? self::fail('no Table 1');
        self::assertSame([0, true], [$table1['toServe'], $table1['served']]);
        self::assertSame(['Table 10', 'Table 1', 'Table 2'], $this->names(), 'a table that has had the course keeps its place');
    }

    #[Test]
    public function aSectionIsOrderedFromItsOwnFirstOrderAndStaysSoOnALaterCourse(): void
    {
        $this->plan = self::em()->find(SeatingPlan::class, $this->plan->getId()) ?? self::fail('no plan');
        $other = new SeatingSection($this->plan, 'Section B', NameNormaliser::key('Section B'), SectionColour::Purple, null);
        self::em()->persist($other);
        $table7 = $this->tableIn($other, 'Table 7');
        $this->event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $this->owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $this->seat('Zainab Bello', $table7, 1);
        self::em()->flush();
        self::assertFalse($this->board()['ordered'], 'before Start service');

        $this->started(self::em()->find(MenuCourse::class, $this->course->getId()));
        self::assertFalse($this->board()['ordered'], 'on, with no course fired');

        $this->arrive('Zainab Bello');
        $this->fire(null, $table7);
        self::assertFalse($this->board()['ordered'], 'another section’s first order');

        $this->arrive('Adaeze Obi');
        $this->fire();
        self::assertTrue($this->board()['ordered'], 'its own first order');

        $dessert = new MenuCourse(self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event'), 'Dessert', null, 1);
        self::em()->persist($dessert);
        $this->started()->setCourse($dessert, new DateTimeImmutable('2027-03-06T20:00:00Z'));
        self::em()->flush();
        $board = $this->board();
        self::assertTrue($board['ordered'], 'a later course with no order here');
        self::assertSame(0, Type\shape(['due' => Type\int()], true)->coerce(Type\vec(Type\mixed_dict())->coerce($board['places'])[0]['course'])['due']);
    }

    #[Test]
    public function eachChangeIsWrittenToTheAuditLogWithTheLeadTheSectionAndTheTableOrOrder(): void
    {
        $this->move($this->table10, 'up');
        $this->build([$this->table1(), $this->table2, $this->table10], '"1"');

        $entries = $this->audited();
        self::assertSame([ServiceQueues::MOVED, ServiceQueues::BUILT], Vec\map($entries, static fn (AuditEntry $one): string => $one->getAction()));
        self::assertSame(['Ifeoma Nduka', $this->owner->getId()->toRfc4122()], [$entries[0]->getActorLabel(), $entries[0]->getActorId()?->toRfc4122()]);
        self::assertSame(['section' => [null, 'Section A'], 'table' => [null, ['kind' => 'name', 'name' => 'Table 10']], 'place' => [3, 2]], $entries[0]->getChanges());
        self::assertSame(['section' => [null, 'Section A'], 'order' => [self::named('Table 1', 'Table 10', 'Table 2'), self::named('Table 1', 'Table 2', 'Table 10')]], $entries[1]->getChanges());

        $shown = Vec\map(self::service(AuditEntryView::class)->shown($this->owner, 'en', ...$entries), static fn (array $one): array => [$one['recorded'], $one['changes']]);
        self::assertSame([
            [[['label' => 'Section', 'value' => 'Section A'], ['label' => 'Table', 'value' => 'Table 10']], ['Place in the queue: 3 → 2']],
            [[['label' => 'Section', 'value' => 'Section A']], ['Queue order: Table 1, Table 10, Table 2 → Table 1, Table 2, Table 10']],
        ], $shown, 'the log a person reads names the section, the table, its place and the order');
    }

    #[Test]
    public function theLogNamesARowAsARowAndABlockOfNumberedSeatsByItsNumbersInTheReadersLanguage(): void
    {
        $plan = self::em()->find(SeatingPlan::class, $this->plan->getId()) ?? self::fail('no plan');
        $section = self::em()->find(SeatingSection::class, $this->section->getId()) ?? self::fail('no section');
        $row = new SeatingRow($plan, 'C', NameNormaliser::key('C'), 100, 100, null);
        $row->setSection($section);
        self::em()->persist($row);

        foreach (Vec\range(1, 11) as $n) {
            $seat = new SeatingSeat($plan, (string) $n, NameNormaliser::key((string) $n), 100, 100, null);
            $seat->setSection($section);
            self::em()->persist($seat);
        }

        self::em()->flush();
        $sectionId = $this->section->getId()->toRfc4122();
        $this->moveKey('row:' . $row->getId()->toRfc4122(), 'forward');
        $this->moveKey('block:' . $sectionId . ':1', 'forward');
        $this->moveKey('block:' . $sectionId . ':2', 'forward');

        $tables = fn (string $locale): array => Vec\map(
            self::service(AuditEntryView::class)->shown($this->owner, $locale, ...$this->audited()),
            static fn (array $one): mixed => $one['recorded'][1]['value'] ?? null,
        );
        self::assertSame(['Row C', 'Seats 1 to 10', 'Seat 11'], $tables('en'));
        self::assertSame(['Rangée C', 'Places 1 à 10', 'Place 11'], $tables('fr'), 'the same entry reads in the language of whoever reads it');
    }

    #[Test]
    public function withoutServiceManageTheQueueIsNotReadNorChangedButFloorStillHasEveryTableAndTheOrder(): void
    {
        $bisi = $this->waiter('bisi@ire.events', 'Bisi Waiter');
        $this->move($this->table10, 'forward');
        $this->caller = $bisi;

        $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/queues');
        self::assertSame(403, $this->statusCode());
        $this->as('POST', $this->queuePath() . '/moves', ['table' => $this->tableKey(), 'move' => 'forward']);
        self::assertSame(403, $this->statusCode());
        $this->as('PUT', $this->queuePath(), ['places' => [$this->tableKey()]], ['HTTP_IF_MATCH' => '"1"']);
        self::assertSame(403, $this->statusCode());

        $floor = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/floor');
        self::assertSame(200, $this->statusCode(), Json\encode($floor));
        $queue = Type\vec(Type\mixed_dict())->coerce($floor['queues'])[0];
        self::assertSame(['Table 10', 'Table 1', 'Table 2'], $this->namesOf(Type\vec(Type\string())->coerce($queue['places'])));
        self::assertSame('Ifeoma Nduka', Type\shape(['by' => Type\shape(['name' => Type\string()], true)], true)->coerce($queue['changed'])['by']['name']);
        self::assertCount(3, Type\vec(Type\mixed_dict())->coerce(Type\vec(Type\mixed_dict())->coerce($floor['courses'])[0]['tables']), 'Floor lists every table as before');
    }

    /** @return array<array-key, mixed> */
    private function move(SeatingTable $table, string $move): array
    {
        return $this->moveKey(self::keyOf($table), $move);
    }

    /** @return array<array-key, mixed> */
    private function moveKey(string $key, string $move): array
    {
        $body = $this->as('POST', $this->queuePath() . '/moves', ['table' => $key, 'move' => $move]);
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return $body;
    }

    /**
     * @param list<SeatingTable> $tables
     *
     * @return array<array-key, mixed>
     */
    private function build(array $tables, ?string $version = null): array
    {
        return $this->as('PUT', $this->queuePath(), ['places' => Vec\map($tables, self::keyOf(...))], null === $version ? [] : ['HTTP_IF_MATCH' => $version]);
    }

    private function moveTo(SeatingTable $table, SeatingSection $section): void
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $table = self::em()->find(SeatingTable::class, $table->getId()) ?? self::fail('no table');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(SeatingPlanEditor::class)->changeTable($event, $table, EntityTag::of($table->getVersion()), $owner, ['sectionId' => $section->getId()->toRfc4122()]);
    }

    private function moveRowTo(SeatingRow $row, SeatingSection $section): void
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $row = self::em()->find(SeatingRow::class, $row->getId()) ?? self::fail('no row');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(SeatingPlanEditor::class)->changeRow($event, $row, EntityTag::of($row->getVersion()), $owner, ['sectionId' => $section->getId()->toRfc4122()]);
    }

    private function moveSeatTo(SeatingSeat $seat, SeatingSection $section): void
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $seat = self::em()->find(SeatingSeat::class, $seat->getId()) ?? self::fail('no seat');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(SeatingPlanEditor::class)->changeSeat($event, $seat, EntityTag::of($seat->getVersion()), $owner, ['sectionId' => $section->getId()->toRfc4122()]);
    }

    private function queuePath(): string
    {
        return '/api/events/' . $this->event->getId()->toRfc4122() . '/service/queues/' . $this->section->getId()->toRfc4122();
    }

    /** @return array<array-key, mixed> Section A on Queue */
    private function board(): array
    {
        $body = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/queues');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Iter\search(Type\vec(Type\mixed_dict())->coerce($body['sections']), fn (array $one): bool => $one['id'] === $this->section->getId()->toRfc4122()) ?? self::fail('no Section A');
    }

    /** @return array<array-key, mixed> Section A's queue as Floor reads it */
    private function queueOf(): array
    {
        $body = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/floor');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Iter\search(Type\vec(Type\mixed_dict())->coerce($body['queues']), fn (array $one): bool => Type\shape(['id' => Type\string()], true)->coerce($one['section'])['id'] === $this->section->getId()->toRfc4122()) ?? self::fail('no Section A');
    }

    /** @return list<string> */
    private function places(): array
    {
        return Vec\map(Type\vec(Type\mixed_dict())->coerce($this->board()['places']), static fn (array $one): string => Type\string()->coerce($one['key']));
    }

    /** @return list<string> */
    private function names(): array
    {
        return $this->namesOf($this->places());
    }

    /**
     * @param list<string> $keys
     *
     * @return list<string> each table's name, a block by its key
     */
    private function namesOf(array $keys): array
    {
        $names = [];

        foreach (self::em()->getRepository(SeatingTable::class)->findAll() as $table) {
            $names[self::keyOf($table)] = $table->getName();
        }

        foreach (self::em()->getRepository(SeatingRow::class)->findAll() as $row) {
            $names['row:' . $row->getId()->toRfc4122()] = $row->getLabel();
        }

        return Vec\map($keys, static fn (string $key): string => $names[$key] ?? $key);
    }

    /** @return list<array{kind: 'name', name: string}> */
    private static function named(string ...$names): array
    {
        return Vec\map($names, static fn (string $name): array => ['kind' => 'name', 'name' => $name]);
    }

    private function table1(): SeatingTable
    {
        return $this->table;
    }

    /** @return list<AuditEntry> */
    private function audited(): array
    {
        self::em()->clear();

        return Vec\values(Vec\filter(
            self::em()->getRepository(AuditEntry::class)->findBy([], ['occurredAt' => 'ASC', 'id' => 'ASC']),
            static fn (AuditEntry $one): bool => Iter\contains([ServiceQueues::MOVED, ServiceQueues::BUILT], $one->getAction()),
        ));
    }

    private function waiter(string $address, string $name): User
    {
        $user = $this->account($address, $name);

        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $user]) as $email) {
            $email->setVerifiedAt(new DateTimeImmutable('2027-03-01T00:00:00Z'));
        }

        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $section = self::em()->find(SeatingSection::class, $this->section->getId()) ?? self::fail('no section');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $station = new StaffStation($event, StationKind::Section, $section->getName(), NameNormaliser::key($section->getName()), $section, 0);
        self::em()->persist($station);
        self::service(StaffRoster::class)->add($event, new StaffDetails($name, null, $address), null, null, $owner, allowShared: true)->setStation($station);
        self::em()->flush();
        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/people', ['address' => $address, 'role' => 'can_work_floor']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return self::em()->find(User::class, $user->getId()) ?? self::fail('no waiter');
    }
}
