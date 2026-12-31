<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Service\HowItsGoing;
use App\Domain\Service\Model\Expected;
use App\Domain\Service\ServiceSteps;
use App\Domain\Staff\Model\StaffDetails;
use App\Domain\Staff\StaffRoster;
use App\Entity\Event;
use App\Entity\SeatingPlan;
use App\Entity\SeatingSection;
use App\Entity\ServiceTray;
use App\Entity\StaffItemStation;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\NeedKind;
use App\Enum\PlateStage;
use App\Enum\SectionColour;
use App\Enum\StationKind;
use App\Http\Access\Grants;
use App\Http\Exception\ApiException;
use App\Locale\NameNormaliser;
use App\Repository\EmailAddressRepository;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** sc-34107: How it's going's figures as the API works them out, the lead's pause and Give to…, and who may read and give. */
final class HowItsGoingTest extends ServiceTestCase
{
    #[Test]
    public function beforeServiceStartsThereIsNothingButThePhase(): void
    {
        $summary = $this->summary();

        self::assertSame(['notStarted', null, null, []], [$summary['phase'], $summary['course'], $summary['counts'], $summary['sections']]);
    }

    #[Test]
    public function everyGuestDueIsCountedOnceAndTheFourAddUpToTheGuestsDue(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Chidi Eze', 'Dayo Ola');
        $this->fire();

        self::assertSame(['due' => 4, 'served' => 0, 'onTray' => 0, 'kitchen' => 0, 'choice' => 0, 'toServe' => 4, 'notHere' => 1], $this->counts(), 'Ese is not here yet');

        $this->itemState('plantain', 'preparing');
        self::assertSame(['due' => 4, 'served' => 0, 'onTray' => 0, 'kitchen' => 4, 'choice' => 0, 'toServe' => 0, 'notHere' => 1], $this->counts(), 'all four are held');

        $order = Type\string()->coerce($this->orderOf('Adaeze Obi')['id']);
        $this->put('/plates/' . $order . '/choice', ['choice' => 'whatsReadyNow']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['kitchen' => 3, 'toServe' => 1], self::some($this->counts(), 'kitchen', 'toServe'), 'What’s ready, now is To serve');

        $tray = $this->startTray();
        self::assertSame(['onTray' => 1, 'toServe' => 0], self::some($this->counts(), 'onTray', 'toServe'));

        $this->toTheTable($tray);
        $this->post('/trays/' . Type\string()->coerce($tray['id']) . '/all-served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['kitchen' => 4, 'served' => 0], self::some($this->counts(), 'kitchen', 'served'), 'the plantain owed To follow is still Preparing');

        $this->itemState('plantain', 'ready');
        self::assertSame(['due' => 4, 'served' => 0, 'onTray' => 0, 'kitchen' => 0, 'choice' => 0, 'toServe' => 4, 'notHere' => 1], $this->counts(), 'Adaeze is owed her plantain');

        self::assertSame(4, Iter\reduce(Vec\values(self::some($this->counts(), 'served', 'onTray', 'kitchen', 'toServe')), static fn (int $sum, int $n): int => $sum + $n, 0));
    }

    #[Test]
    public function aGuestOwedABringAfterPlateIsToServeUntilItIsServed(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $marks = self::marksOf($tray);
        $this->put('/trays/' . Type\string()->coerce($tray['id']) . '/marks', ['plateId' => $marks[0]['plateId'], 'item' => 'plantain', 'mark' => 'bringAfter']);
        $this->put('/trays/' . Type\string()->coerce($tray['id']) . '/marks', ['plateId' => $marks[0]['plateId'], 'item' => 'jollof rice', 'mark' => 'on']);
        $this->put('/trays/' . Type\string()->coerce($tray['id']) . '/marks', ['plateId' => $marks[0]['plateId'], 'item' => '~chefs-choice', 'mark' => 'on']);

        foreach (['/check', '/take-to-table', '/all-served'] as $step) {
            $this->post('/trays/' . Type\string()->coerce($tray['id']) . $step);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }

        self::assertSame(['served' => 0, 'toServe' => 1], self::some($this->counts(), 'served', 'toServe'));

        $owed = $this->startTray();
        $this->toTheTable($owed);
        $this->post('/trays/' . Type\string()->coerce($owed['id']) . '/all-served');
        self::assertSame(['served' => 1, 'toServe' => 0], self::some($this->counts(), 'served', 'toServe'));
    }

    #[Test]
    public function anItemIsHeldUpOnceItsDishersTimePassesOrFifteenMinutesWithNoTime(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('plantain', 'preparing', 5);

        $this->at('19:04:59');
        self::assertSame([null, 1], self::heldUp($this->summary(), 'plantain'));
        self::assertSame([], $this->alertsOf('heldUp'));

        $this->at('19:05:00');
        self::assertSame([5, 1], self::heldUp($this->summary(), 'plantain'));
        self::assertCount(1, $this->alertsOf('heldUp'));

        $this->itemState('plantain', 'ready');
        $this->itemState('plantain', 'preparing');
        $this->at('19:19:59');
        self::assertSame([null, 1], self::heldUp($this->summary(), 'plantain'), 'fifteen minutes from 19:05');

        $this->at('19:20:00');
        self::assertSame([15, 1], self::heldUp($this->summary(), 'plantain'));

        $this->itemState('plantain', 'ready');
        self::assertSame([], $this->alertsOf('heldUp'), 'it leaves once Ready');
    }

    #[Test]
    public function aSectionWithNobodyOnItIsAlertedWhileAnyOfItsGuestsIsToServe(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();

        $section = Type\vec(Type\mixed_dict())->coerce($this->summary()['sections'])[0];
        self::assertSame(['Section A', 0, null, 1, 0], [$section['name'], $section['people'], $section['leftEach'], $section['due'], $section['served']]);
        self::assertCount(1, $this->alertsOf('nobody'));

        $this->waiter('bisi@ire.events', 'Bisi Waiter');
        self::assertSame([], $this->alertsOf('nobody'));
        self::assertSame([1, 1], [Type\vec(Type\mixed_dict())->coerce($this->summary()['sections'])[0]['people'], Type\vec(Type\mixed_dict())->coerce($this->summary()['sections'])[0]['leftEach']]);
    }

    /** sc-215894: the Queue opens a section with no tables too, so the Sections card has a row to mark for it. */
    #[Test]
    public function aSectionWithNoTablesIsListedWithNothingDue(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $plan = self::em()->find(SeatingPlan::class, $this->plan->getId()) ?? self::fail('no plan');
        self::em()->persist(new SeatingSection($plan, 'Section E', NameNormaliser::key('Section E'), SectionColour::Purple, null));
        self::em()->flush();

        $sections = Type\vec(Type\mixed_dict())->coerce($this->summary()['sections']);
        self::assertSame(
            [['Section A', 1, 0], ['Section E', 0, 0]],
            Vec\map($sections, static fn (array $one): array => [$one['name'], $one['due'], $one['served']]),
        );
        self::assertCount(1, $this->alertsOf('nobody'), 'nothing is to serve on Section E');
    }

    #[Test]
    public function sectionsGoMostLeftEachFirstTiesByNameNumbersByValueAndNobodyFirstWhileAnyoneIsToServe(): void
    {
        $sections = HowItsGoing::ordered([
            ['name' => 'Section 10', 'people' => 1, 'toServe' => 2, 'leftEach' => 2],
            ['name' => 'Section 2', 'people' => 1, 'toServe' => 2, 'leftEach' => 2],
            ['name' => 'Garden', 'people' => 2, 'toServe' => 9, 'leftEach' => 5],
            ['name' => 'Terrace', 'people' => 0, 'toServe' => 1, 'leftEach' => null],
            ['name' => 'Bar', 'people' => 0, 'toServe' => 0, 'leftEach' => null],
        ]);

        self::assertSame(['Terrace', 'Garden', 'Section 2', 'Section 10', 'Bar'], Vec\map($sections, static fn (array $one): string => $one['name']));
    }

    #[Test]
    public function theLeadPausesATrayAndGivesItToAnotherWaiterOnItsSection(): void
    {
        $bisi = $this->waiter('bisi@ire.events', 'Bisi Waiter');
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $id = Type\string()->coerce($tray['id']);
        $this->markAll($tray, 'on');

        $this->post('/trays/' . $id . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $paused = $this->alertsOf('paused');
        self::assertCount(1, $paused);
        self::assertSame(['Ifeoma Nduka', 'Ifeoma Nduka'], [Type\mixed_dict()->coerce($paused[0]['waiter'])['name'], Type\mixed_dict()->coerce($paused[0]['pausedBy'])['name']]);

        $this->give($id, $bisi, $this->owner);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $given = self::trayOf($this->read(), $id);
        self::assertSame(['Bisi Waiter', null, 'Ifeoma Nduka'], [Type\mixed_dict()->coerce($given['waiter'])['name'], $given['paused'], Type\mixed_dict()->coerce(Type\mixed_dict()->coerce($given['given'])['by'])['name']]);
        self::assertSame('on', self::marksOf($given)[0]['mark'] ?? null, 'its marks stay');
        self::assertSame([], $this->alertsOf('paused'), 'the pause ends');

        $this->as('DELETE', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/trays/' . $id . '/pause', ['expected' => ['plates' => $this->stagesOnTray($id)]]);
        $this->assertRefused(409, 'https://soirely.com/errors/tray_given');
        self::assertSame('Bisi Waiter has this tray now.', $this->last()['detail'] ?? null);

        $this->give($id, $this->owner, $this->owner);
        $this->assertRefused(409, 'https://soirely.com/errors/tray_given');
        self::assertSame(['Bisi Waiter', 'Ifeoma Nduka'], [Type\mixed_dict()->coerce($this->last()['waiter'])['name'], Type\mixed_dict()->coerce($this->last()['givenBy'])['name']], 'a second give is refused naming who has it now');

        $this->caller = $bisi;
        $this->post('/trays/' . $id . '/check');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function aLeadWhoGaveTheirOwnTrayPausesItOnItsNewWaitersLineAndMayGiveItBack(): void
    {
        $bisi = $this->waiter('bisi@ire.events', 'Bisi Waiter');
        $this->onTheSection('owner@ire.events', 'Ifeoma Nduka');
        $this->arrive('Adaeze Obi');
        $this->fire();
        $id = Type\string()->coerce($this->startTray()['id']);
        $this->post('/trays/' . $id . '/pause');
        $this->give($id, $bisi, $this->owner);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->leadPause($id, $this->owner);
        $this->assertRefused(409, 'https://soirely.com/errors/tray_given');
        self::assertSame('Bisi Waiter', Type\mixed_dict()->coerce($this->last()['waiter'])['name'], 'a lead who saw somebody else on it is told who has it now');

        $this->leadPause($id, $bisi);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $paused = $this->alertsOf('paused');
        self::assertCount(1, $paused);
        self::assertSame(['Bisi Waiter', 'Ifeoma Nduka'], [Type\mixed_dict()->coerce($paused[0]['waiter'])['name'], Type\mixed_dict()->coerce($paused[0]['pausedBy'])['name']]);

        $this->as('DELETE', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/trays/' . $id . '/pause', ['expected' => ['plates' => $this->stagesOnTray($id)]]);
        $this->assertRefused(409, 'https://soirely.com/errors/tray_given');
        $this->as('DELETE', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/trays/' . $id . '/pause', ['expected' => ['plates' => $this->stagesOnTray($id)], 'waiter' => $bisi->getId()->toRfc4122()]);
        $this->assertRefused(409, 'https://soirely.com/errors/tray_given');
        self::assertCount(1, $this->alertsOf('paused'), 'Carry on reads no waiter: a lead who was its first waiter is refused as any first waiter is');

        $this->give($id, $this->owner, $bisi);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->post('/trays/' . $id . '/pause', ['expected' => ['plates' => $this->stagesOnTray($id)]]);
        self::assertSame(['Ifeoma Nduka', 200], [Type\mixed_dict()->coerce(self::trayOf($this->read(), $id)['waiter'])['name'], $this->statusCode()], 'a tray given back is theirs again');

        $this->caller = $bisi;
        $this->post('/trays/' . $id . '/check');
        $this->assertRefused(409, 'https://soirely.com/errors/tray_given');
        $this->leadPause($id, $this->owner);
        self::assertSame(403, $this->statusCode(), 'only a lead sends the waiter they saw');
    }

    #[Test]
    public function aCarryOnThatLosesTheRaceToAGiveIsRefusedNamingWhoHasTheTray(): void
    {
        $bisi = $this->waiter('bisi@ire.events', 'Bisi Waiter');
        $this->arrive('Adaeze Obi');
        $this->fire();
        $id = Type\string()->coerce($this->startTray()['id']);
        $this->post('/trays/' . $id . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $loaded = self::em()->find(ServiceTray::class, Uuid::fromString($id)) ?? self::fail('no tray');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');

        $steps = [...$loaded->getSteps(), ['step' => ServiceTray::GIVE, 'at' => '2027-03-06T19:00:00.000+00:00', 'by' => $owner->getId()->toRfc4122(), 'from' => $owner->getId()->toRfc4122(), 'to' => $bisi->getId()->toRfc4122()]];
        $this->db()->executeStatement('UPDATE service_trays SET waiter_id = :bisi, steps = :steps WHERE id = :id', ['bisi' => $bisi->getId()->toRfc4122(), 'steps' => Json\encode($steps), 'id' => $id]);

        try {
            self::service(ServiceSteps::class)->pause($loaded, false, new Expected(Type\dict(Type\string(), Type\backed_enum(PlateStage::class))->coerce($this->stagesOnTray($id))), Grants::everything(), $owner);
            self::fail('the Carry on went through');
        } catch (ApiException $refused) {
            self::assertSame(ErrorCode::TrayGiven, $refused->errorCode, 'the give that won is named, not a stage the tray was never at');
        }
    }

    #[Test]
    public function giveToIsOnlyToSomebodyElseOnTheSectionAndOnlyAPausedTray(): void
    {
        $this->waiter('bisi@ire.events', 'Bisi Waiter');
        $stranger = $this->account('kemi@ire.events', 'Kemi Stranger');
        $this->arrive('Adaeze Obi');
        $this->fire();
        $id = Type\string()->coerce($this->startTray()['id']);

        $this->give($id, $stranger, $this->owner);
        $this->assertRefused(409, 'https://soirely.com/errors/tray_given');

        $this->post('/trays/' . $id . '/pause');
        $this->give($id, $stranger, $this->owner);
        $this->assertRefused(422, 'https://soirely.com/errors/validation_failed');
        $this->give($id, $this->owner, $this->owner);
        $this->assertRefused(422, 'https://soirely.com/errors/validation_failed');
    }

    #[Test]
    public function leftEachLeavesOutGuestsWaitingOnTheKitchen(): void
    {
        $this->waiter('bisi@ire.events', 'Bisi Waiter');
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('plantain', 'preparing');

        self::assertSame(0, $this->sectionA()['leftEach'], 'both are held');

        $order = Type\string()->coerce($this->orderOf('Adaeze Obi')['id']);
        $this->put('/plates/' . $order . '/choice', ['choice' => 'whatsReadyNow']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(1, $this->sectionA()['leftEach']);
    }

    #[Test]
    public function aFlaggedGuestLeftBehindIsAlertedButNotWhileHeldAndLeavesOnceServed(): void
    {
        $this->flag('Bola Ade');
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        self::assertSame([], $this->alertsOf('leftBehind'), 'nobody at the table is served yet');

        $tray = $this->startTray();
        $id = Type\string()->coerce($tray['id']);
        [, $bola] = Type\vec(Type\string())->coerce($tray['plates']);
        $this->markAll($tray, 'on');
        $this->takeOff($id, $bola);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        foreach (['/check', '/take-to-table', '/all-served'] as $step) {
            $this->post('/trays/' . $id . $step);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }

        $left = $this->alertsOf('leftBehind');
        self::assertCount(1, $left);
        self::assertSame(['Bola Ade', ['peanuts']], [Type\mixed_dict()->coerce($left[0]['guest'])['name'], Type\mixed_dict()->coerce(Type\mixed_dict()->coerce($left[0]['guest'])['flags'])['allergens']]);

        $this->itemState('plantain', 'preparing');
        self::assertSame([], $this->alertsOf('leftBehind'), 'not while the kitchen holds her');

        $this->itemState('plantain', 'ready');
        self::assertCount(1, $this->alertsOf('leftBehind'));

        $again = $this->startTray();
        self::assertSame([$bola], $again['plates']);
        $this->toTheTable($again);
        $this->post('/trays/' . Type\string()->coerce($again['id']) . '/plates/' . $bola . '/served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([], $this->alertsOf('leftBehind'), 'it leaves once she is served');
    }

    #[Test]
    public function aFlaggedGuestAloneAtATableIsNotLeftBehind(): void
    {
        $this->flag('Bola Ade');
        $this->arrive('Bola Ade');
        $this->fire();

        self::assertSame(1, $this->counts()['toServe']);
        self::assertSame([], $this->alertsOf('leftBehind'));
    }

    #[Test]
    public function aStationWithNobodyOnItIsAlertedWhileItsItemIsToServeAndLeavesOnceSomebodyIsOnIt(): void
    {
        $grill = new StaffStation($this->event, StationKind::Place, 'Grill', NameNormaliser::key('Grill'), null, 0);
        self::em()->persist($grill);
        self::em()->persist(new StaffItemStation($this->course, 'jollof rice', $grill));
        self::em()->flush();
        $this->arrive('Adaeze Obi');
        $this->fire();

        $alerts = $this->alertsOf('stationNobody');
        self::assertCount(1, $alerts);
        self::assertSame(['Grill', 'station:' . $grill->getId()->toRfc4122()], [Type\mixed_dict()->coerce($alerts[0]['station'])['name'], $alerts[0]['id']]);

        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $station = self::em()->find(StaffStation::class, $grill->getId()) ?? self::fail('no grill');
        self::service(StaffRoster::class)->add($event, new StaffDetails('Tayo Cook', null, 'tayo@ire.events'), null, null, $owner, allowShared: true)->setStation($station);
        self::em()->flush();

        self::assertSame([], $this->alertsOf('stationNobody'));
    }

    #[Test]
    public function anAllergyConcernIsAlertedUntilItsOwedPlateIsServed(): void
    {
        $this->flag('Adaeze Obi');
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $this->toTheTable($tray);
        $plate = Type\string()->coerce(Type\vec(Type\mixed())->coerce($tray['plates'])[0]);
        $this->post('/trays/' . Type\string()->coerce($tray['id']) . '/plates/' . $plate . '/served');
        $this->post('/plates/' . $plate . '/sent-back', ['reason' => 'allergyConcern']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $concerns = $this->alertsOf('allergy');
        self::assertSame([$plate], Vec\map($concerns, static fn (array $one): mixed => $one['plate']));
        $guest = Type\mixed_dict()->coerce($concerns[0]['guest']);
        self::assertSame(['Adaeze Obi', '1', ['peanuts']], [$guest['name'], $guest['seat'], Type\mixed_dict()->coerce($guest['flags'])['allergens']]);

        $again = $this->startTray();
        $this->toTheTable($again);
        $this->post('/trays/' . Type\string()->coerce($again['id']) . '/plates/' . Type\string()->coerce(Type\vec(Type\mixed())->coerce($again['plates'])[0]) . '/served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([], $this->alertsOf('allergy'));
    }

    #[Test]
    public function theLeadPausesAWaitersTrayAndOnlyTheLeadMay(): void
    {
        $bisi = $this->waiter('bisi@ire.events', 'Bisi Waiter');
        $kemi = $this->waiter('kemi@ire.events', 'Kemi Waiter');
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->caller = $bisi;
        $id = Type\string()->coerce($this->startTray()['id']);

        $this->caller = $kemi;
        $this->post('/trays/' . $id . '/pause');
        $this->assertRefused(403, 'https://soirely.com/errors/tray_not_yours');
        self::assertSame('Bisi Waiter', Type\mixed_dict()->coerce($this->last()['waiter'])['name']);

        $this->caller = $this->owner;
        $this->post('/trays/' . $id . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $paused = $this->alertsOf('paused');
        self::assertCount(1, $paused);
        self::assertSame(['Bisi Waiter', 'Ifeoma Nduka'], [Type\mixed_dict()->coerce($paused[0]['waiter'])['name'], Type\mixed_dict()->coerce($paused[0]['pausedBy'])['name']]);

        $this->caller = $bisi;
        $onNext = self::trayOf($this->read(), $id);
        self::assertSame(['Bisi Waiter', 'Ifeoma Nduka'], [Type\mixed_dict()->coerce($onNext['waiter'])['name'], Type\mixed_dict()->coerce(Type\mixed_dict()->coerce($onNext['paused'])['by'])['name']], 'Next names the lead who paused it');
    }

    #[Test]
    public function withoutServiceManageTheSummaryAndGiveToAreRefused(): void
    {
        $bisi = $this->waiter('bisi@ire.events', 'Bisi Waiter');
        $this->arrive('Adaeze Obi');
        $this->fire();
        $id = Type\string()->coerce($this->startTray()['id']);
        $this->post('/trays/' . $id . '/pause');
        $this->caller = $bisi;

        $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/how-its-going');
        self::assertSame(403, $this->statusCode(), Json\encode($this->last()));
        $this->give($id, $bisi, $this->owner);
        self::assertSame(403, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function anotherOrganisationsEventIsNotFound(): void
    {
        $this->caller = $this->account('other@elsewhere.events', 'Tunde Other');

        $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/how-its-going');
        self::assertSame(404, $this->statusCode(), Json\encode($this->last()));
    }

    /** @return array<array-key, mixed> */
    private function summary(): array
    {
        $body = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/how-its-going');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return $body;
    }

    /** @return array<string, int> */
    private function counts(): array
    {
        return Type\dict(Type\string(), Type\int())->coerce($this->summary()['counts']);
    }

    /**
     * @param array<string, int> $counts
     *
     * @return array<string, int>
     */
    private static function some(array $counts, string ...$keys): array
    {
        $some = [];

        foreach ($keys as $key) {
            $some[$key] = $counts[$key];
        }

        return $some;
    }

    /**
     * @param array<array-key, mixed> $summary
     *
     * @return array{0: mixed, 1: mixed}
     */
    private static function heldUp(array $summary, string $key): array
    {
        $item = Iter\search(Type\vec(Type\mixed_dict())->coerce($summary['kitchen']), static fn (array $one): bool => $one['key'] === $key) ?? self::fail('no ' . $key);

        return [$item['heldUp'], $item['waiting']];
    }

    /** @return list<array<array-key, mixed>> */
    private function alertsOf(string $kind): array
    {
        return Vec\filter(Type\vec(Type\mixed_dict())->coerce($this->summary()['alerts']), static fn (array $one): bool => $one['kind'] === $kind);
    }

    private function leadPause(string $trayId, User $saw): void
    {
        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/trays/' . $trayId . '/pause', ['expected' => ['plates' => $this->stagesOnTray($trayId)], 'waiter' => $saw->getId()->toRfc4122()]);
    }

    private function give(string $trayId, User $to, User $saw): void
    {
        $this->raw('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/trays/' . $trayId . '/give', ['to' => $to->getId()->toRfc4122(), 'waiter' => $saw->getId()->toRfc4122()]);
    }

    private function waiter(string $address, string $name): User
    {
        $user = $this->account($address, $name);

        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $user]) as $email) {
            $email->setVerifiedAt(new DateTimeImmutable('2027-03-01T00:00:00Z'));
        }

        $this->onTheSection($address, $name);
        $caller = $this->caller;
        $this->caller = $this->owner;
        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/people', ['address' => $address, 'role' => 'can_work_floor']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->caller = $caller;

        return self::em()->find(User::class, $user->getId()) ?? self::fail('no waiter');
    }

    private function onTheSection(string $address, string $name): void
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $section = self::em()->find(SeatingSection::class, $this->section->getId()) ?? self::fail('no section');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $station = self::em()->getRepository(StaffStation::class)->findOneBy(['section' => $section]) ?? new StaffStation($event, StationKind::Section, $section->getName(), NameNormaliser::key($section->getName()), $section, 0);
        self::em()->persist($station);
        self::service(StaffRoster::class)->add($event, new StaffDetails($name, null, $address), null, null, $owner, allowShared: true)->setStation($station);
        self::em()->flush();
    }

    /** @return array<array-key, mixed> */
    private function sectionA(): array
    {
        return Type\vec(Type\mixed_dict())->coerce($this->summary()['sections'])[0];
    }

    private function flag(string $name): void
    {
        $by = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(GuestNeedsRecord::class)->write($this->guests[$name], new GuestNeeds([NeedKind::Allergen->value => ['peanuts']], [], null), $by);
        self::em()->flush();
    }

    private function at(string $time): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-06T' . $time . 'Z'));
    }
}
