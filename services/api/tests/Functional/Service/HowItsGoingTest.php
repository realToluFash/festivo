<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Service\HowItsGoing;
use App\Domain\Staff\Model\StaffDetails;
use App\Domain\Staff\StaffRoster;
use App\Entity\Event;
use App\Entity\SeatingSection;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\StationKind;
use App\Locale\NameNormaliser;
use App\Repository\EmailAddressRepository;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;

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

        self::assertSame(['due' => 4, 'served' => 0, 'onTray' => 0, 'kitchen' => 0, 'toServe' => 4, 'notHere' => 1], $this->counts(), 'Ese is not here yet');

        $this->itemState('plantain', 'preparing');
        self::assertSame(['due' => 4, 'served' => 0, 'onTray' => 0, 'kitchen' => 4, 'toServe' => 0, 'notHere' => 1], $this->counts(), 'all four are held');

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
        self::assertSame(['due' => 4, 'served' => 0, 'onTray' => 0, 'kitchen' => 0, 'toServe' => 4, 'notHere' => 1], $this->counts(), 'Adaeze is owed her plantain');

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

        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $section = self::em()->find(SeatingSection::class, $this->section->getId()) ?? self::fail('no section');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $station = self::em()->getRepository(StaffStation::class)->findOneBy(['section' => $section]) ?? new StaffStation($event, StationKind::Section, $section->getName(), NameNormaliser::key($section->getName()), $section, 0);
        self::em()->persist($station);
        self::service(StaffRoster::class)->add($event, new StaffDetails($name, null, $address), null, null, $owner, allowShared: true)->setStation($station);
        self::em()->flush();
        $caller = $this->caller;
        $this->caller = $this->owner;
        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/people', ['address' => $address, 'role' => 'can_work_floor']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->caller = $caller;

        return self::em()->find(User::class, $user->getId()) ?? self::fail('no waiter');
    }

    private function at(string $time): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-06T' . $time . 'Z'));
    }
}
