<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Entity\SeatingTable;
use App\Repository\EmailAddressRepository;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;

/** sc-4026: each table's wait and Behind, each section's Behind, and the floor lead's alerts, as the API works them out. */
final class RoomWaitsTest extends ServiceTestCase
{
    #[Test]
    public function aTableWaitsFromTheFireInWholeMinutesAndIsBehindAtTwentyNotNineteen(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();

        $this->at('19:19:59');
        self::assertSame([19, false], $this->waitOf());
        self::assertFalse($this->sectionBehind());

        $this->at('19:20:00');
        self::assertSame([20, true], $this->waitOf());
        self::assertTrue($this->sectionBehind());
        self::assertSame(20, $this->room()['behindAfter'], 'the Key says the minute a tile turns Behind');
    }

    #[Test]
    public function aSeatingPlanWhoseMenuHasNoCourseYetStillReadsItsTablesAndWhoSitsAtThem(): void
    {
        $this->arrive('Adaeze Obi');
        self::em()->remove($this->course);
        self::em()->flush();

        $floor = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/floor');
        self::assertSame(200, $this->statusCode(), Json\encode($floor));
        self::assertSame([], $floor['courses']);

        $tables = Type\vec(Type\mixed_dict())->coerce($floor['tables']);
        self::assertSame([$this->tableKey()], Vec\map($tables, static fn (array $one): mixed => $one['key']));
        self::assertSame(['Section A', null], [Type\mixed_dict()->coerce($tables[0]['section'])['name'], $tables[0]['firedAt']]);
        $guests = Type\vec(Type\mixed_dict())->coerce($tables[0]['guests']);
        self::assertSame(
            [null, 'notHereYet', 'notHereYet', 'notHereYet', 'notHereYet'],
            Vec\map($guests, static fn (array $one): mixed => $one['noOrder']),
            'an arrived guest is not fired yet, one still to come is not here yet',
        );
    }

    #[Test]
    public function aCourseReadCarriesTheTablesSoTheFloorReadListsNoneOfItsOwn(): void
    {
        $floor = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/floor');
        self::assertSame(200, $this->statusCode(), Json\encode($floor));

        self::assertSame([], $floor['tables']);
    }

    #[Test]
    public function aTableWithNothingToServeHasNoWait(): void
    {
        self::assertSame([null, false], $this->waitOf(), 'nobody here yet');

        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('plantain', 'preparing', 5);
        $this->at('19:30:00');

        self::assertSame([null, false], $this->waitOf(), 'a held guest is waiting on the kitchen');
    }

    #[Test]
    public function aGuestWhoArrivesAfterTheFireWaitsFromTheirArrival(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $this->toTheTable($tray);
        $this->post('/trays/' . Type\string()->coerce($tray['id']) . '/all-served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->at('19:25:00');
        $this->arriveAtTheDoor('Bola Ade');
        $this->at('19:31:00');

        self::assertSame([6, false], $this->waitOf());
    }

    #[Test]
    public function aTrayOnItsWayClearsBehindAndItComesBackOnceThatTrayIsServedWithGuestsStillToServe(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Chidi Eze', 'Dayo Ola');
        $this->fire();
        $this->at('19:22:00');
        self::assertSame([22, true], $this->waitOf());

        $tray = $this->startTray();
        self::assertSame([22, true], $this->waitOf(), 'a started tray is not on its way');

        $this->toTheTable($tray);
        self::assertSame([22, false], $this->waitOf(), 'on its way');

        $this->post('/trays/' . Type\string()->coerce($tray['id']) . '/all-served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([22, true], $this->waitOf(), 'the fourth guest is still to serve');
    }

    #[Test]
    public function anOwedPlateWaitsFromWhenItBecameOwed(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $this->toTheTable($tray);
        $plate = Type\string()->coerce(Type\vec(Type\mixed())->coerce($tray['plates'])[0]);
        $this->post('/trays/' . Type\string()->coerce($tray['id']) . '/plates/' . $plate . '/served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->at('19:25:00');
        $this->post('/plates/' . $plate . '/sent-back', ['reason' => 'dropped']);
        $this->at('19:40:00');

        self::assertSame([15, false], $this->waitOf());
    }

    #[Test]
    public function aSectionBehindIsOneAlertNamingItsLongestWaitLeavesOnceNoTableIsBehindAndIsRaisedAgainWhenItFallsBehindAgain(): void
    {
        $second = $this->tableIn($this->section, 'Table 2');
        $this->seat('Femi Ojo', $second, 1);
        self::em()->flush();
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Chidi Eze', 'Dayo Ola', 'Femi Ojo');
        $this->fire();
        $this->at('19:05:00');
        $this->fire(null, $second);
        $this->at('19:21:00');
        $this->post('/requests', ['table' => self::keyOf($second), 'seat' => null, 'kind' => 'other', 'words' => 'Napkins']);

        $this->at('19:26:00');
        $alerts = $this->alerts();
        self::assertSame(['request', 'behind'], Vec\map($alerts, static fn (array $one): mixed => $one['kind']), Json\encode($alerts));
        self::assertSame(['behind', $this->tableKey(), 26, 'Section A', '2027-03-06T19:20:00.000+00:00'], [$alerts[1]['kind'], $alerts[1]['table'], $alerts[1]['wait'], Type\mixed_dict()->coerce($alerts[1]['section'])['name'], $alerts[1]['since']]);

        $trays = [];
        foreach ([$this->tableKey(), self::keyOf($second)] as $key) {
            $trays[$key] = $this->startTray($key);
            $this->toTheTable($trays[$key]);
        }

        self::assertSame(['request'], Vec\map($this->alerts(), static fn (array $one): mixed => $one['kind']), 'no table behind');

        $this->at('19:30:00');
        $this->post('/trays/' . Type\string()->coerce($trays[$this->tableKey()]['id']) . '/all-served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $again = $this->alerts();
        self::assertSame(['behind', 'request'], Vec\map($again, static fn (array $one): mixed => $one['kind']), 'raised again, so newest');
        self::assertSame(['behind', $this->tableKey(), 30, '2027-03-06T19:30:00.000+00:00'], [$again[0]['kind'], $again[0]['table'], $again[0]['wait'], $again[0]['since']], 'the fourth guest is still to serve');
    }

    #[Test]
    public function tablesInNoSectionAreOneSectionWithItsOwnBehindAlertNamingTheLongestWait(): void
    {
        $loose = self::em()->find(SeatingTable::class, $this->table->getId()) ?? self::fail('no table');
        $loose->setSection(null);
        $second = $this->tableIn($this->section, 'Table 2');
        $second->setSection(null);
        $this->seat('Femi Ojo', $second, 1);
        self::em()->flush();
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Chidi Eze', 'Dayo Ola', 'Femi Ojo');
        $this->fire();
        $this->at('19:05:00');
        $this->fire(null, $second);
        $this->at('19:22:00');
        $this->post('/requests', ['table' => self::keyOf($second), 'seat' => null, 'kind' => 'other', 'words' => 'Napkins']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        $this->at('19:26:00');
        $alerts = $this->alerts();
        self::assertSame([['id' => null, 'behind' => true]], $this->room()['sections']);
        self::assertSame([['behind:none', $this->tableKey(), 26, null, '2027-03-06T19:20:00.000+00:00']], Vec\map($alerts, static fn (array $one): array => [$one['id'], $one['table'], $one['wait'], $one['section'], $one['since']]), 'one alert, naming the longest wait');

        $this->at('19:28:00');
        $tray = $this->startTray();
        $this->toTheTable($tray);
        self::assertSame([['request', '2027-03-06T19:27:00.000+00:00'], ['behind', '2027-03-06T19:20:00.000+00:00']], Vec\map($this->alerts(), static fn (array $one): array => [$one['kind'], $one['since']]), 'kept while Table 2 stays Behind');

        $this->toTheTable($this->startTray(self::keyOf($second)));
        self::assertSame(['request'], Vec\map($this->alerts(), static fn (array $one): mixed => $one['kind']), 'no table behind');
        self::assertSame([['id' => null, 'behind' => false]], $this->room()['sections']);

        $this->at('19:30:00');
        $this->post('/trays/' . Type\string()->coerce($tray['id']) . '/all-served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $again = $this->alerts();
        self::assertSame(['behind', 'request'], Vec\map($again, static fn (array $one): mixed => $one['kind']), 'raised again, so newest');
        self::assertSame(['behind:none', $this->tableKey(), 30, null, '2027-03-06T19:30:00.000+00:00'], [$again[0]['id'], $again[0]['table'], $again[0]['wait'], $again[0]['section'], $again[0]['since']], 'a fresh since, not the first episode\'s');
    }

    #[Test]
    public function aTableHeldPastTwentyMinutesFallsBehindWhenTheHoldLifts(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('plantain', 'preparing', 15);
        $this->at('19:25:00');
        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => 'other', 'words' => 'Napkins']);
        $this->at('19:39:00');
        self::assertSame(['request'], Vec\map($this->alerts(), static fn (array $one): mixed => $one['kind']), 'held, so not Behind');

        $this->at('19:40:00');
        $this->itemState('plantain', 'ready');
        $this->at('19:41:00');
        $alerts = $this->alerts();

        self::assertSame(['behind', 'request'], Vec\map($alerts, static fn (array $one): mixed => $one['kind']), Json\encode($alerts));
        self::assertSame([41, '2027-03-06T19:40:00.000+00:00'], [$alerts[0]['wait'], $alerts[0]['since']], 'Behind from the hold lifting, not from the fire');
    }

    #[Test]
    public function aSectionKeepsWhenItFellBehindWhileAnyOfItsTablesStaysBehind(): void
    {
        $second = $this->tableIn($this->section, 'Table 2');
        $this->seat('Femi Ojo', $second, 1);
        self::em()->flush();
        $this->arrive('Adaeze Obi', 'Femi Ojo');
        $this->fire();
        $this->at('19:05:00');
        $this->fire(null, $second);
        $this->at('19:18:00');
        $this->post('/requests', ['table' => self::keyOf($second), 'seat' => null, 'kind' => 'other', 'words' => 'Napkins']);
        $this->at('19:21:00');
        self::assertSame(['behind'], Vec\map($this->alerts(), static fn (array $one): mixed => $one['kind']));

        $this->at('19:27:00');
        $this->toTheTable($this->startTray());
        $alerts = $this->alerts();

        self::assertSame(['request', 'behind'], Vec\map($alerts, static fn (array $one): mixed => $one['kind']), 'another table Behind adds nothing and moves nothing');
        self::assertSame([self::keyOf($second), '2027-03-06T19:20:00.000+00:00'], [$alerts[1]['table'], $alerts[1]['since']]);
    }

    #[Test]
    public function aRequestOpenFiveMinutesIsAlertedUntilClosedAndAMomentNeverIs(): void
    {
        $body = $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => 'other', 'words' => 'More water']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\string()->coerce($body['id']);
        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => 'moment', 'words' => 'Speech soon']);

        $this->at('19:04:59');
        self::assertSame([], $this->alerts());

        $this->at('19:05:00');
        self::assertSame([['request', $id]], Vec\map($this->alerts(), static fn (array $one): array => [$one['kind'], $one['request']]));

        $this->post('/requests/' . $id . '/taken');
        self::assertCount(1, $this->alerts(), 'taking it does not clear it');

        $this->post('/requests/' . $id . '/done');
        self::assertSame([], $this->alerts());
    }

    #[Test]
    public function anAllergyConcernIsAlertedAtOnceUntilItsPlateIsServedAgain(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $this->toTheTable($tray);
        $plate = Type\string()->coerce(Type\vec(Type\mixed())->coerce($tray['plates'])[0]);
        $this->post('/trays/' . Type\string()->coerce($tray['id']) . '/plates/' . $plate . '/served');
        $this->post('/plates/' . $plate . '/sent-back', ['reason' => 'allergyConcern']);

        self::assertSame([['allergy', $plate, ['id' => $this->guests['Adaeze Obi']->getId()->toRfc4122(), 'name' => 'Adaeze Obi']]], Vec\map($this->alerts(), static fn (array $one): array => [$one['kind'], $one['plate'], Dict\select_keys(Type\dict(Type\string(), Type\mixed())->coerce($one['guest']), ['id', 'name'])]));

        $again = $this->startTray();
        $this->toTheTable($again);
        $this->post('/trays/' . Type\string()->coerce($again['id']) . '/all-served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::assertSame([], $this->alerts());
    }

    #[Test]
    public function alertsAreTheFloorLeadsAndListedNewestFirst(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => 'other', 'words' => 'Napkins']);
        $this->at('19:21:00');

        self::assertSame(['behind', 'request'], Vec\map($this->alerts(), static fn (array $one): mixed => $one['kind']));

        $waiter = $this->account('bisi@ire.events', 'Bisi Waiter');

        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $waiter]) as $email) {
            $email->setVerifiedAt(new DateTimeImmutable('2027-03-01T00:00:00Z'));
        }

        self::em()->flush();
        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/people', ['address' => 'bisi@ire.events', 'role' => 'can_work_floor']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->caller = $waiter;

        self::assertNull($this->room()['alerts'], 'no alerts without service.manage');
        self::assertSame([21, true], $this->waitOf(), 'the wait is still shown');
    }

    private function at(string $time): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-06T' . $time . 'Z'));
    }

    /** @return array<array-key, mixed> */
    private function room(): array
    {
        $floor = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/floor');
        self::assertSame(200, $this->statusCode(), Json\encode($floor));

        return Type\mixed_dict()->coerce($floor['room']);
    }

    /** @return array{0: ?int, 1: bool} */
    private function waitOf(?string $key = null): array
    {
        $key ??= $this->tableKey();
        $tables = Type\vec(Type\shape(['key' => Type\string(), 'wait' => Type\nullable(Type\int()), 'behind' => Type\bool()]))->coerce($this->room()['tables']);
        $table = Iter\search($tables, static fn (array $one): bool => $one['key'] === $key) ?? self::fail('no table ' . $key);

        return [$table['wait'], $table['behind']];
    }

    private function sectionBehind(): bool
    {
        $sections = Type\vec(Type\shape(['id' => Type\nullable(Type\string()), 'behind' => Type\bool()]))->coerce($this->room()['sections']);

        return (Iter\search($sections, fn (array $one): bool => $one['id'] === $this->section->getId()->toRfc4122()) ?? self::fail('no section'))['behind'];
    }

    /** @return list<array<array-key, mixed>> */
    private function alerts(): array
    {
        $sc4026 = ['behind', 'request', 'allergy'];

        // Section A has nobody on it here, which sc-34107 alerts; HowItsGoingTest covers those.
        return Vec\filter(Type\vec(Type\mixed_dict())->coerce($this->room()['alerts']), static fn (array $one): bool => Iter\contains($sc4026, $one['kind']));
    }
}
