<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Staff\Model\StaffDetails;
use App\Domain\Staff\StaffRoster;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Membership;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\Role;
use App\Entity\SeatingSection;
use App\Entity\SeatingTable;
use App\Entity\StaffMember;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\EventStatus;
use App\Enum\MembershipStatus;
use App\Enum\NeedKind;
use App\Enum\SectionColour;
use App\Enum\SeededRole;
use App\Enum\StationKind;
use App\Locale\NameNormaliser;
use App\Repository\EmailAddressRepository;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\File;
use Psl\Filesystem;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use ZipArchive;

/** sc-4029: the night's figures read back from its steps, once service has ended. */
final class HowServiceWentTest extends ServiceTestCase
{
    use PutsPeopleOnEvents;

    private SeatingSection $sectionB;

    private SeatingTable $tableB;

    private SeatingTable $tableNone;

    private MenuCourse $dessert;

    protected function setUp(): void
    {
        parent::setUp();
        $this->sectionB = new SeatingSection($this->plan, 'Section B', NameNormaliser::key('Section B'), SectionColour::Blue, null);
        self::em()->persist($this->sectionB);
        $this->tableB = $this->tableIn($this->sectionB, 'Table 2');
        $this->tableNone = $this->tableIn($this->sectionB, 'Table 3');
        $this->tableNone->setSection(null);
        $this->seat('Funmi Bello', $this->tableB, 1);
        $this->seat('Gbenga Okoro', $this->tableNone, 1);
        $this->dessert = new MenuCourse($this->event, 'Dessert', null, 1);
        $this->dessert->listOwnItems(['Cake']);
        self::em()->persist($this->dessert);
        $coffee = new MenuCourse($this->event, 'Coffee', null, 2);
        $coffee->listOwnItems(['Coffee']);
        self::em()->persist($coffee);
        self::em()->flush();
    }

    #[Test]
    public function aCourseHasItsTimesItsWaitsAndTheTablesThatWereEverBehind(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Funmi Bello');
        $this->fire();
        $this->fire(null, $this->tableB);
        $this->at('19:09');
        $tray = $this->startTray();
        $this->toTheTable($tray);
        $this->at('19:10');
        $this->tick($tray, 'Adaeze Obi');
        $this->at('19:15:30');
        $this->tick($tray, 'Bola Ade');
        $this->at('19:21');
        $late = $this->startTray(self::keyOf($this->tableB));
        $this->toTheTable($late);
        $this->at('19:22');
        $this->allServed($late);
        $this->fire($this->dessert);
        $this->endService('19:30');

        self::assertSame([
            ['name' => 'Main', 'firedAt' => '2027-03-06T20:00:00+01:00', 'firstServedAt' => '2027-03-06T20:10:00+01:00', 'lastServedAt' => '2027-03-06T20:22:00+01:00', 'served' => 3, 'due' => 3, 'medianWait' => 930, 'longestWait' => 1320, 'tablesBehind' => 1],
            ['name' => 'Dessert', 'firedAt' => '2027-03-06T20:22:00+01:00', 'firstServedAt' => null, 'lastServedAt' => null, 'served' => 0, 'due' => 2, 'medianWait' => null, 'longestWait' => null, 'tablesBehind' => 0],
            ['name' => 'Coffee', 'firedAt' => null, 'firstServedAt' => null, 'lastServedAt' => null, 'served' => 0, 'due' => 0, 'medianWait' => null, 'longestWait' => null, 'tablesBehind' => 0],
        ], $this->without($this->rows('courses'), 'id'));
        self::assertEqualsWithDelta(765.0, $this->section('Section A')['medianWait'], 0.001, 'the mean of 600 and 930, the two middle waits');
    }

    #[Test]
    public function aPlateOwedAndAPlateSentBackEachCountInTheCourseTheyWereFor(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Chidi Eze', 'Dayo Ola');
        $this->fire();
        $this->itemState('plantain', 'preparing');
        $this->put('/plates/' . $this->orderId('Adaeze Obi') . '/choice', ['choice' => 'whatsReadyNow']);
        $now = $this->startTray();
        $this->toTheTable($now);
        $this->allServed($now);
        $this->itemState('plantain', 'ready');

        $rest = $this->startTray();
        $bola = Iter\search(self::marksOf($rest), fn (array $mark): bool => $mark['plateId'] === $this->orderId('Bola Ade') && 'plantain' === $mark['item']) ?? self::fail('Bola is not on it');
        $this->markAll($rest, 'on');
        $this->put('/trays/' . $rest['id'] . '/marks', ['plateId' => $bola['plateId'], 'item' => 'plantain', 'mark' => 'bringAfter']);
        $this->post('/trays/' . $rest['id'] . '/check');
        $this->post('/trays/' . $rest['id'] . '/take-to-table');
        $this->allServed($rest);

        foreach (['wrongDish' => 'Adaeze Obi', 'notRight' => 'Bola Ade', 'dropped' => 'Adaeze Obi', 'allergyConcern' => 'Bola Ade'] as $reason => $name) {
            $plate = $this->orderId($name);
            $this->post('/plates/' . $plate . '/sent-back', ['reason' => $reason]);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

            while ('served' !== $this->stagesOf([$plate])[$plate]) {
                $again = $this->startTray();
                $this->toTheTable($again);
                $this->allServed($again);
            }
        }

        $this->endService('19:30');

        self::assertSame([['bringAfter' => 1, 'toFollow' => 1, 'wrongDish' => 1, 'notRight' => 1, 'dropped' => 1, 'allergyConcern' => 1]], $this->without($this->rows('sentBack'), 'course'));
    }

    #[Test]
    public function anItemCountsEachTimeItWasMarkedPreparingAndEveryGuestItHeldOnce(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('plantain', 'preparing', 10);
        $this->at('19:02');
        $this->itemState('plantain', 'preparing', 5);
        $this->put('/plates/' . $this->orderId('Adaeze Obi') . '/choice', ['choice' => 'whatsReadyNow']);
        $this->at('19:04');
        $this->itemState('plantain', 'ready');
        $this->at('19:10');
        $this->itemState('plantain', 'preparing');
        $this->at('19:17:30');
        $this->itemState('plantain', 'ready');
        $this->itemState('jollof rice', 'preparing');
        $this->endService('19:20');

        $kitchen = $this->rows('kitchen');
        self::assertSame(['Main', 'Dessert', 'Coffee'], Vec\map($kitchen, static fn (array $one): mixed => Type\mixed_dict()->coerce($one['course'])['name']));
        self::assertSame([
            ['name' => 'Jollof rice', 'station' => 'Pass', 'times' => 1, 'longest' => 150, 'held' => 1],
            ['name' => 'Plantain', 'station' => 'Pass', 'times' => 2, 'longest' => 450, 'held' => 2],
        ], $kitchen[0]['items'], 'a new ready time is not another time, and Adaeze, who took what was ready, was still held before');
        self::assertSame([], $kitchen[1]['items']);
    }

    #[Test]
    public function aRunOutSaysWhoMarkedItWhatGuestsGotAndWhoChoseAtTheTable(): void
    {
        $this->course = self::em()->find(MenuCourse::class, $this->course->getId()) ?? self::fail('no course');
        $this->course->listOwnItems(['Jollof rice', 'Plantain', 'Moin moin']);
        self::em()->flush();
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Chidi Eze');
        $this->fire();
        $this->takeOffEveryPlate('moin moin');
        $this->at('19:05');
        $this->itemState('plantain', 'runOut');
        $this->replace('plantain', 'moin moin', 'Adaeze Obi');
        $this->replace('plantain', null, 'Bola Ade');
        $this->post('/course/' . $this->courseId() . '/items/asks', ['item' => 'plantain', 'guest' => $this->guestId('Chidi Eze')]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->post('/course/' . $this->courseId() . '/items/answers', ['item' => 'plantain', 'with' => 'moin moin', 'guest' => $this->guestId('Chidi Eze')]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('19:20');
        $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'plantain']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('19:25');
        $this->itemState('plantain', 'runOut');
        $this->endService('19:30');

        self::assertSame([
            ['item' => 'Plantain', 'course' => 'Main', 'station' => 'Pass', 'at' => '2027-03-06T20:05:00+01:00', 'by' => 'Ifeoma Nduka', 'availableAt' => '2027-03-06T20:20:00+01:00', 'availableBy' => 'Ifeoma Nduka', 'instead' => [['with' => 'Moin moin', 'count' => 2], ['with' => null, 'count' => 1]], 'chosen' => 1],
            ['item' => 'Plantain', 'course' => 'Main', 'station' => 'Pass', 'at' => '2027-03-06T20:25:00+01:00', 'by' => 'Ifeoma Nduka', 'availableAt' => null, 'availableBy' => null, 'instead' => [], 'chosen' => 0],
        ], $this->rows('ranOut'));
    }

    #[Test]
    public function aFlagCountsItsGuestsOnceAndADietRulesNothingOut(): void
    {
        $dish = new MenuDish($this->course, null, 'Satay', null, ['peanuts'], [], 1);
        self::em()->persist($dish);
        self::em()->flush();
        $this->flag('Adaeze Obi', NeedKind::Allergen, ['peanuts'], 'Strawberries');
        $this->flag('Bola Ade', NeedKind::Allergen, ['peanuts']);
        $this->flag('Chidi Eze', NeedKind::Diet, ['halal']);
        $this->flag('Ese Ugo', NeedKind::Diet, ['vegan']);
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Chidi Eze');
        $this->fire();
        $this->fire($this->dessert);
        $this->db()->executeStatement('UPDATE service_plates SET items = :items WHERE guest_id = :guest AND course_id = :course', ['items' => Json\encode([['key' => 'satay', 'name' => 'Satay']]), 'guest' => $this->guestId('Adaeze Obi'), 'course' => $this->courseId()]);
        self::em()->clear();
        $tray = $this->startTray();
        $this->toTheTable($tray);
        $this->tick($tray, 'Adaeze Obi');
        $this->tick($tray, 'Chidi Eze');
        $cake = $this->startTray(null, $this->dessert);
        $this->toTheTable($cake);
        $this->tick($cake, 'Chidi Eze', $this->dessert);
        $this->endService('19:30');

        self::assertSame([
            ['kind' => 'allergen', 'code' => 'peanuts', 'guests' => 2, 'served' => 1, 'ruledOut' => 1],
            ['kind' => 'allergen', 'code' => 'other', 'guests' => 1, 'served' => 1, 'ruledOut' => null],
            ['kind' => 'diet', 'code' => 'halal', 'guests' => 1, 'served' => 1, 'ruledOut' => null],
        ], $this->rows('flags'), 'Ese never came, and Chidi, served two courses, counts once');
        $whole = Json\encode($this->summary());
        self::assertFalse(Str\contains($whole, 'Strawberries'), 'an Other’s words could name somebody');
        self::assertFalse(Str\contains($whole, 'Adaeze'), 'no guest is named');
    }

    #[Test]
    public function guestsWithFlagsWhomNoCourseWasFiredForHaveNoRow(): void
    {
        $this->flag('Adaeze Obi', NeedKind::Allergen, ['peanuts']);
        $this->flag('Bola Ade', NeedKind::Diet, ['vegetarian']);
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->started(self::em()->find(MenuCourse::class, $this->course->getId()));
        $this->endService('19:30');

        self::assertSame([], $this->rows('flags'));
        self::assertSame("\u{FEFF}Flag,Guests,Served,\"Served an item their allergy rules out\"\r\n", $this->files()['flagged-guests.csv']);
    }

    #[Test]
    public function aGuestWhoseOnlyPlateWasSentBackIsNotServedYetWasServedWhatTheirAllergyRulesOut(): void
    {
        self::em()->persist(new MenuDish($this->course, null, 'Satay', null, ['peanuts'], [], 1));
        self::em()->flush();
        $this->flag('Adaeze Obi', NeedKind::Allergen, ['peanuts']);
        $this->flag('Bola Ade', NeedKind::Allergen, ['peanuts']);
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->db()->executeStatement('UPDATE service_plates SET items = :items', ['items' => Json\encode([['key' => 'satay', 'name' => 'Satay']])]);
        self::em()->clear();
        $tray = $this->startTray();
        $this->toTheTable($tray);
        $this->at('19:10');
        $this->tick($tray, 'Adaeze Obi');
        $this->tick($tray, 'Bola Ade');
        $this->undo($this->orderId('Bola Ade'));
        $this->at('19:12');
        $this->post('/plates/' . $this->orderId('Adaeze Obi') . '/sent-back', ['reason' => 'allergyConcern']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->endService('19:30');

        self::assertSame([['kind' => 'allergen', 'code' => 'peanuts', 'guests' => 2, 'served' => 0, 'ruledOut' => 1]], $this->rows('flags'), 'Bola’s tick was undone, so nothing reached them');
        self::assertSame(0, $this->rows('courses')[0]['served']);
        self::assertSame(0, $this->section('Section A')['served']);
        self::assertSame([
            ['name' => 'Ifeoma Nduka', 'tables' => 0, 'served' => 0, 'trays' => 1, 'done' => 0, 'declined' => 0],
        ], $this->section('Section A')['people'], 'who ticked Adaeze Served worked the section, and served nobody who kept their plate');

        $this->caller = $this->waiter('bisi@ire.events', 'Bisi Waiter', $this->section);
        $again = $this->startTray();
        $this->toTheTable($again);
        $this->tick($again, 'Adaeze Obi');
        $this->caller = $this->owner;
        self::assertSame(1, $this->section('Section A')['served']);
        self::assertSame([
            ['name' => 'Bisi Waiter', 'tables' => 1, 'served' => 1, 'trays' => 1, 'done' => 0, 'declined' => 0],
            ['name' => 'Ifeoma Nduka', 'tables' => 1, 'served' => 1, 'trays' => 1, 'done' => 0, 'declined' => 0],
        ], $this->section('Section A')['people'], 'both ticked a guest who is served now');
    }

    #[Test]
    public function everybodyWhoWorkedASectionHasALineUnderItWhateverTookThemThere(): void
    {
        $bisi = $this->waiter('bisi@ire.events', 'Bisi Waiter', $this->section);
        $mei = $this->waiter('mei@ire.events', 'Mei Waiter', $this->section);
        $this->waiter('zed@ire.events', 'Zed Waiter', $this->sectionB);
        $this->asWellAt($mei, $this->sectionB);
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Funmi Bello', 'Gbenga Okoro');
        $this->fire();
        $this->fire(null, $this->tableB);
        $this->fire(null, $this->tableNone);

        foreach ([[$bisi, $this->table], [$mei, $this->tableB], [$bisi, $this->tableNone]] as [$waiter, $table]) {
            $this->caller = $waiter;
            $tray = $this->startTray(self::keyOf($table));
            $this->toTheTable($tray);
            $this->allServed($tray);
        }

        $this->caller = $this->owner;
        $this->fire($this->dessert, $this->tableB);
        $helped = $this->startTray(self::keyOf($this->tableB), $this->dessert);
        $this->toTheTable($helped);
        $this->allServed($helped);
        $this->closeRequest('done', 'A high chair');
        $this->closeRequest('declined', 'More bread');
        $this->takeOffSection($mei);
        $this->endService('19:30');
        $after = $this->rows('sections');
        self::em()->clear();

        self::assertSame(['Section A', 'Section B', null], Vec\map($after, static fn (array $one): mixed => $one['name']));
        self::assertSame([
            ['name' => 'Bisi Waiter', 'tables' => 1, 'served' => 2, 'trays' => 1, 'done' => 0, 'declined' => 0],
            ['name' => 'Mei Waiter', 'tables' => 0, 'served' => 0, 'trays' => 0, 'done' => 0, 'declined' => 0],
            ['name' => 'Ifeoma Nduka', 'tables' => 0, 'served' => 0, 'trays' => 0, 'done' => 1, 'declined' => 1],
        ], $after[0]['people'], 'the owner, off the roster, after everyone on it');
        self::assertSame([
            ['name' => 'Mei Waiter', 'tables' => 1, 'served' => 1, 'trays' => 1, 'done' => 0, 'declined' => 0],
            ['name' => 'Zed Waiter', 'tables' => 0, 'served' => 0, 'trays' => 0, 'done' => 0, 'declined' => 0],
            ['name' => 'Ifeoma Nduka', 'tables' => 1, 'served' => 1, 'trays' => 1, 'done' => 0, 'declined' => 0],
        ], $after[1]['people'], 'Mei was on it As well, and has left it since');
        self::assertSame([1, 2, 1], [$after[1]['tables'], $after[1]['trays'], $after[1]['served']], 'Funmi, served two courses, counts once');
        self::assertSame([['name' => 'Bisi Waiter', 'tables' => 1, 'served' => 1, 'trays' => 1, 'done' => 0, 'declined' => 0]], $after[2]['people']);
        self::assertSame([1, 1], [$after[0]['done'], $after[0]['declined']]);
    }

    #[Test]
    public function aRequestClosedAfterServiceEndedIsClosedAndOneNobodyClosedIsStillOpen(): void
    {
        $this->started();
        $this->closeRequest('done', 'A high chair');
        $this->closeRequest('declined', 'More bread', 'moment');
        $water = $this->request('Water', 'other');
        $this->endService('19:30');
        self::assertSame(['kind' => 'other', 'done' => 0, 'declined' => 0, 'open' => 1], $this->rows('requests')[2]);

        $this->at('19:40');
        $this->post('/requests/' . $water . '/done');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->closeRequest('declined', 'A taxi', 'other');
        $this->request('A blanket', 'other');

        self::assertSame([
            ['kind' => 'table', 'done' => 1, 'declined' => 0, 'open' => 0],
            ['kind' => 'moment', 'done' => 0, 'declined' => 1, 'open' => 0],
            ['kind' => 'other', 'done' => 1, 'declined' => 1, 'open' => 1],
            ['kind' => 'plate', 'done' => 0, 'declined' => 0, 'open' => 0],
        ], $this->rows('requests'));
        $place = ['kind' => 'table', 'name' => 'Table 1', 'seats' => []];
        self::assertSame([
            ['reason' => 'None left, "sorry"', 'kind' => 'moment', 'table' => $place, 'at' => '2027-03-06T20:00:00+01:00', 'by' => 'Ifeoma Nduka'],
            ['reason' => 'None left, "sorry"', 'kind' => 'other', 'table' => $place, 'at' => '2027-03-06T20:40:00+01:00', 'by' => 'Ifeoma Nduka'],
        ], $this->rows('declined'));
        self::assertSame([2, 2], [$this->section('Section A')['done'], $this->section('Section A')['declined']]);
    }

    #[Test]
    public function aPlateServedAfterServiceEndedCountsLikeAnyOther(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $tray = $this->startTray();
        $this->toTheTable($tray);
        $this->at('19:10');
        $this->tick($tray, 'Adaeze Obi');
        $this->endService('19:15');
        self::assertSame([1, 2, 600, 0], $this->mainFigures());

        $this->at('19:50');
        $this->tick($tray, 'Bola Ade');
        self::assertSame([2, 2, 3000, 0], $this->mainFigures(), 'on its way to the table, so never Behind');
        self::assertSame('2027-03-06T20:50:00+01:00', $this->rows('courses')[0]['lastServedAt']);
        self::assertSame('2027-03-06T20:15:00+01:00', $this->summary()['endedAt']);

        $this->post('/plates/' . $this->orderId('Adaeze Obi') . '/sent-back', ['reason' => 'dropped']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(1, $this->rows('sentBack')[0]['dropped']);
        $this->at('20:15');
        self::assertSame(1, $this->rows('courses')[0]['tablesBehind'], 'the plate owed since 19:50 is late');
        $again = $this->startTray();
        $this->toTheTable($again);
        $this->allServed($again);
        self::assertSame([2, 2], [$this->rows('courses')[0]['served'], $this->section('Section A')['trays']]);
    }

    #[Test]
    public function anItemMarkedAfterServiceEndedCountsLikeAnyOther(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('jollof rice', 'preparing');
        $this->at('19:05');
        $this->itemState('plantain', 'runOut');
        $this->endService('19:15');
        self::assertNull($this->rows('ranOut')[0]['availableAt']);

        $this->at('19:20');
        $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'plantain']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('19:25');
        $this->itemState('jollof rice', 'ready');
        $this->itemState('plantain', 'preparing');
        $this->at('19:30');
        $this->itemState('jollof rice', 'preparing');
        $this->at('23:00');

        $ranOut = $this->rows('ranOut')[0];
        self::assertSame(['2027-03-06T20:20:00+01:00', 'Ifeoma Nduka'], [$ranOut['availableAt'], $ranOut['availableBy']]);
        self::assertSame([
            ['name' => 'Jollof rice', 'station' => 'Pass', 'times' => 2, 'longest' => 1500, 'held' => 1],
            ['name' => 'Plantain', 'station' => 'Pass', 'times' => 1, 'longest' => 300, 'held' => 1],
        ], $this->rows('kitchen')[0]['items'], 'one never marked Ready stops at the last step, however late it is read');
    }

    #[Test]
    public function aStepUndoneNeverHappened(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $tray = $this->startTray();
        $this->toTheTable($tray);
        $this->at('19:05');
        $this->itemState('jollof rice', 'preparing');
        $this->at('19:10');
        $this->tick($tray, 'Adaeze Obi');
        $this->endService('19:15');

        $this->at('19:40');
        $this->itemState('plantain', 'preparing');
        $this->undo(Type\string()->coerce($this->db()->fetchOne("SELECT id FROM service_items WHERE item_key = 'plantain'")));
        $this->tick($tray, 'Bola Ade');
        $this->undo($this->orderId('Bola Ade'));

        self::assertSame([1, 2, 600], Vec\slice($this->mainFigures(), 0, 3));
        self::assertSame('2027-03-06T20:10:00+01:00', $this->rows('courses')[0]['lastServedAt']);
        self::assertSame([
            ['name' => 'Jollof rice', 'station' => 'Pass', 'times' => 1, 'longest' => 600, 'held' => 0],
        ], $this->rows('kitchen')[0]['items'], 'Plantain was never marked, and Jollof rice stops when service ended, not at a step undone later');
    }

    #[Test]
    public function aToFollowPlateARunOutEmptiedStillCounts(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('plantain', 'preparing');
        $this->put('/plates/' . $this->orderId('Adaeze Obi') . '/choice', ['choice' => 'whatsReadyNow']);
        $tray = $this->startTray();
        $this->toTheTable($tray);
        $this->tick($tray, 'Adaeze Obi');
        $this->at('19:10');
        $this->itemState('plantain', 'runOut');
        $this->replace('plantain', null, 'Adaeze Obi');
        self::assertSame(0, $this->db()->fetchOne('SELECT COUNT(*) FROM service_plates WHERE NOT is_order'), 'the owed plate is gone');
        $this->endService('19:30');

        self::assertSame([['bringAfter' => 0, 'toFollow' => 1, 'wrongDish' => 0, 'notRight' => 0, 'dropped' => 0, 'allergyConcern' => 0]], $this->without($this->rows('sentBack'), 'course'));
    }

    #[Test]
    public function anEventThatFinishedWithServiceOnEndedItThenAndOneWithNoServiceHasNothing(): void
    {
        $this->finishAt('2027-03-06T23:00:00Z');
        self::assertNull($this->line());
        $this->readIt();
        $this->assertRefused(409, ErrorCode::ServiceNotEnded->type());

        $this->started(self::em()->find(MenuCourse::class, $this->course->getId()));
        self::em()->clear();
        self::assertSame(['at' => '2027-03-07T00:00:00+01:00', 'fired' => 0, 'courses' => 3], $this->line());
        self::assertSame('2027-03-07T00:00:00+01:00', $this->summary()['endedAt']);
    }

    #[Test]
    public function beforeServiceEndsTheReadAndTheFilesAreRefusedAndTheOverviewHasNoLine(): void
    {
        $this->fire();

        foreach (['', '/csv'] as $path) {
            $this->readIt($path);
            $this->assertRefused(409, ErrorCode::ServiceNotEnded->type());
        }

        self::assertNull($this->line());
        $this->endService('19:30');
        self::assertSame(['at' => '2027-03-06T20:30:00+01:00', 'fired' => 1, 'courses' => 3], $this->line());
    }

    #[Test]
    public function fromOutsideOnlyWhoeverEditsOrRunsTheFloorReadsIt(): void
    {
        $levels = ['can_run_floor' => 200, 'can_edit' => 200, 'can_work_floor' => 403, 'can_work_pass' => 403, 'can_view' => 403, 'can_check_in' => 403];
        $people = [];

        foreach ($levels as $role => $status) {
            $people[$role] = $this->worker($role . '@ire.events', $role, $role);
        }

        $this->fire();
        $this->endService('19:30');

        foreach ($levels as $role => $status) {
            $this->caller = $people[$role];

            foreach (['', '/csv'] as $path) {
                $this->readIt($path);
                self::assertSame($status, $this->statusCode(), $role . $path);
            }

            $this->as('GET', $this->path('/service/ended'));
            self::assertSame($status, $this->statusCode(), $role);
        }

        $this->caller = $this->account('other@elsewhere.events', 'Tunde Other');
        $this->readIt();
        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function aMemberWhoOnlyReadsTheEventReadsIt(): void
    {
        $people = [];

        foreach ([EventRole::CanView, EventRole::CanCheckIn] as $role) {
            $people[$role->value] = $this->member($role->value . '@ire.events', $role);
        }

        $this->fire();
        $this->endService('19:30');

        foreach ($people as $role => $user) {
            $this->caller = $user;

            foreach (['', '/csv'] as $path) {
                $this->readIt($path);
                self::assertSame(200, $this->statusCode(), $role . $path);
            }

            $this->as('GET', $this->path('/service/ended'));
            self::assertSame(200, $this->statusCode(), $role);
        }
    }

    #[Test]
    public function theZipHoldsEightFilesOneWithOnlyItsHeadings(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->closeRequest('declined', 'More bread');
        $this->endService('19:30');

        $files = $this->files();
        self::assertSame(['courses.csv', 'sent-back-and-owed.csv', 'kitchen.csv', 'what-ran-out.csv', 'flagged-guests.csv', 'sections-and-waiters.csv', 'requests.csv', 'requests-declined.csv'], Vec\keys($files));
        self::assertSame("\u{FEFF}Item,Course,Station,\"Run out at\",\"Run out by\",\"Available again at\",\"Available again by\",\"Got instead\",\"Chosen at the table\"\r\n", $files['what-ran-out.csv']);
        self::assertTrue(Str\ends_with($files['requests-declined.csv'], "\r\n\"None left, \"\"sorry\"\"\",\"Something for the table\",\"Table 1\",2027-03-06T20:00:00+01:00,\"Ifeoma Nduka\"\r\n"), $files['requests-declined.csv']);
        self::assertTrue(Str\contains($files['courses.csv'], "\r\nMain,2027-03-06T20:00:00+01:00,,,0,1,,,1\r\n"), $files['courses.csv']);
        self::assertTrue(Str\ends_with($files['courses.csv'], "\r\nCoffee,,,,,,,,\r\n"), $files['courses.csv']);
        self::assertTrue(Str\ends_with($files['requests.csv'], "\r\n\"All requests\",0,1,0,1\r\n"), $files['requests.csv']);

        foreach ($files as $name => $content) {
            $rows = Vec\map(Vec\filter(Str\split($content, "\r\n"), static fn (string $line): bool => '' !== $line), static fn (string $line): int => Iter\count(\str_getcsv($line, escape: '')));
            self::assertCount(1, Vec\unique($rows), $name . ' has as many fields in every row as in its headings');
        }
    }

    private function at(string $time): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-06T' . $time . 'Z'));
    }

    private function endService(string $time): void
    {
        $this->at($time);
        $caller = $this->caller;
        $this->caller = $this->owner;
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');

        if (EventStatus::Draft === $event->getStatus()) {
            $event->makeLive(new DateTimeImmutable('2027-03-06T12:00:00Z'));
            self::em()->flush();
        }

        $this->post('/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->caller = $caller;
    }

    private function finishAt(string $time): void
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $event->makeLive(new DateTimeImmutable('2027-03-06T12:00:00Z'));
        $event->end(new DateTimeImmutable($time));
        self::em()->flush();
        self::mockTime(new DateTimeImmutable('2027-03-07T09:00:00Z'));
    }

    private function path(string $path): string
    {
        return '/api/events/' . $this->event->getId()->toRfc4122() . $path;
    }

    private function readIt(string $path = ''): void
    {
        $this->client->request('GET', $this->path('/service/how-it-went' . $path), server: ['HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($this->caller), 'HTTP_ACCEPT_LANGUAGE' => 'en']);
    }

    /** @return array<array-key, mixed> */
    private function summary(): array
    {
        self::em()->clear();
        $this->readIt();
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $this->last();
    }

    /** @return ?array<array-key, mixed> */
    private function line(): ?array
    {
        $body = $this->as('GET', $this->path('/service/ended'));
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Type\nullable(Type\mixed_dict())->coerce($body['ended']);
    }

    /** @return list<array<array-key, mixed>> */
    private function rows(string $card): array
    {
        return Type\vec(Type\mixed_dict())->coerce($this->summary()[$card]);
    }

    /** @return list<mixed> the main course's guests served and due, its longest wait and its tables behind */
    private function mainFigures(): array
    {
        $main = $this->rows('courses')[0];

        return [$main['served'], $main['due'], $main['longestWait'], $main['tablesBehind']];
    }

    /** @return array<array-key, mixed> */
    private function section(string $name): array
    {
        return Iter\search($this->rows('sections'), static fn (array $one): bool => $one['name'] === $name) ?? self::fail('no ' . $name);
    }

    /**
     * @param list<array<array-key, mixed>> $rows
     *
     * @return list<array<array-key, mixed>>
     */
    private function without(array $rows, string $key): array
    {
        return Vec\map($rows, static function (array $row) use ($key): array {
            unset($row[$key]);

            return $row;
        });
    }

    /** @return array<string, string> */
    private function files(): array
    {
        $this->readIt('/csv');
        self::assertSame(200, $this->statusCode());
        self::assertSame('attachment; filename=how-service-went-2027-03-06.zip', $this->client->getResponse()->headers->get('Content-Disposition'));
        $path = Filesystem\create_temporary_file();
        File\write($path, (string) $this->client->getResponse()->getContent(), File\WriteMode::Truncate);
        $zip = new ZipArchive();
        self::assertTrue($zip->open($path));
        $files = [];

        for ($at = 0; $at < $zip->numFiles; ++$at) {
            $files[(string) $zip->getNameIndex($at)] = (string) $zip->getFromIndex($at);
        }

        $zip->close();
        Filesystem\delete_file($path);

        return $files;
    }

    private function guestId(string $name): string
    {
        return $this->guests[$name]->getId()->toRfc4122();
    }

    private function orderId(string $name, ?MenuCourse $course = null): string
    {
        return Type\string()->coerce($this->db()->fetchOne('SELECT id FROM service_plates WHERE is_order AND guest_id = :guest AND course_id = :course', ['guest' => $this->guestId($name), 'course' => $this->courseId($course)]));
    }

    /** @param array<array-key, mixed> $tray */
    private function tick(array $tray, string $name, ?MenuCourse $course = null): void
    {
        $this->post('/trays/' . Type\string()->coerce($tray['id']) . '/plates/' . $this->orderId($name, $course) . '/served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @param array<array-key, mixed> $tray */
    private function allServed(array $tray): void
    {
        $id = Type\string()->coerce($tray['id']);

        foreach (Vec\keys($this->stagesOnTray($id)) as $plate) {
            $this->post('/trays/' . $id . '/plates/' . $plate . '/served');
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }
    }

    private function undo(string $subject): void
    {
        $this->post('/undo', ['subject' => $subject]);
        self::assertSame(204, $this->statusCode(), Json\encode($this->last()));
    }

    private function replace(string $item, ?string $with, string $guest): void
    {
        $this->post('/course/' . $this->courseId() . '/items/replacements', ['item' => $item, 'with' => $with, 'guest' => $this->guestId($guest), 'expected' => null]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** The course's own items are everybody's: one a guest is offered instead cannot be on their plate already. */
    private function takeOffEveryPlate(string $key): void
    {
        foreach ($this->db()->fetchAllKeyValue('SELECT id, items FROM service_plates') as $id => $items) {
            $kept = Vec\filter(Type\vec(Type\shape(['key' => Type\string(), 'name' => Type\nullable(Type\string())]))->coerce(Json\decode(Type\string()->coerce($items))), static fn (array $item): bool => $item['key'] !== $key);
            $this->db()->executeStatement('UPDATE service_plates SET items = :items WHERE id = :id', ['items' => Json\encode($kept), 'id' => $id]);
        }

        self::em()->clear();
    }

    private function request(string $words, string $kind = 'table'): string
    {
        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => $kind, 'words' => $words]);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));

        return Type\string()->coerce($this->db()->fetchOne('SELECT id FROM guest_requests WHERE words = :words', ['words' => $words]));
    }

    private function closeRequest(string $how, string $words, string $kind = 'table'): void
    {
        $id = $this->request($words, $kind);
        'done' === $how ? $this->post('/requests/' . $id . '/done') : $this->post('/requests/' . $id . '/declined', ['reason' => 'None left, "sorry"']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @param list<string> $codes */
    private function flag(string $name, NeedKind $kind, array $codes, ?string $other = null): void
    {
        $by = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $guest = self::em()->find(Guest::class, $this->guests[$name]->getId()) ?? self::fail('no guest');
        self::service(GuestNeedsRecord::class)->write($guest, new GuestNeeds([$kind->value => null === $other ? $codes : [...$codes, NeedKind::OTHER]], null === $other ? [] : [$kind->value => $other], null), $by);
        self::em()->flush();
    }

    private function member(string $address, EventRole $role): User
    {
        $user = $this->account($address, $role->value);
        $organisation = $this->event->getOrganisation();
        $seeded = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => SeededRole::Member]) ?? self::fail('no member role');
        self::em()->persist(new Membership($organisation, $user, $seeded, MembershipStatus::Active, new DateTimeImmutable('2027-03-01T00:00:00Z')));
        self::em()->flush();
        self::onEvent($user, $this->event->getId()->toRfc4122(), $role);

        return $user;
    }

    private function worker(string $address, string $name, string $role): User
    {
        $user = $this->account($address, $name);

        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $user]) as $email) {
            $email->setVerifiedAt(new DateTimeImmutable('2027-03-01T00:00:00Z'));
        }

        self::em()->flush();
        $this->as('POST', $this->path('/people'), ['address' => $address, 'role' => $role]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return self::em()->find(User::class, $user->getId()) ?? self::fail('no ' . $name);
    }

    private function waiter(string $address, string $name, SeatingSection $section): User
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(StaffRoster::class)->add($event, new StaffDetails($name, null, $address), null, null, $owner, allowShared: true)->setStation($this->stationOf($section));
        self::em()->flush();

        return $this->worker($address, $name, 'can_work_floor');
    }

    private function stationOf(SeatingSection $section): StaffStation
    {
        $section = self::em()->find(SeatingSection::class, $section->getId()) ?? self::fail('no section');
        $station = self::em()->getRepository(StaffStation::class)->findOneBy(['section' => $section]) ?? new StaffStation(self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event'), StationKind::Section, $section->getName(), NameNormaliser::key($section->getName()), $section, 0);
        self::em()->persist($station);
        self::em()->flush();

        return $station;
    }

    private function entryOf(User $user): StaffMember
    {
        return self::em()->getRepository(StaffMember::class)->findOneBy(['fullName' => $user->getName()]) ?? self::fail('not on the roster');
    }

    private function asWellAt(User $user, SeatingSection $section): void
    {
        $this->entryOf($user)->setAsWellStation($this->stationOf($section), new DateTimeImmutable('2027-03-07T02:00:00Z'));
        self::em()->flush();
    }

    private function takeOffSection(User $user): void
    {
        $this->at('19:05');
        $entry = $this->entryOf($user);
        $entry->setStation(null);
        $entry->setAsWellStation(null);
        self::em()->flush();
    }
}
