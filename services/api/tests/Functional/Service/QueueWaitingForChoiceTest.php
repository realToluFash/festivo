<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Staff\Model\StaffDetails;
use App\Domain\Staff\StaffRoster;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\MenuDish;
use App\Entity\SeatAssignment;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingSection;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\StationKind;
use App\Locale\NameNormaliser;
use App\Repository\EmailAddressRepository;
use App\Tests\Traits\StoresMealAnswers;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;

/** sc-148469: a place's line on Queue counts each guest waiting for a choice once, in no other count, and the Owed tag follows the owed count. */
final class QueueWaitingForChoiceTest extends ServiceTestCase
{
    use StoresMealAnswers;

    private MenuDish $chicken;

    protected function setUp(): void
    {
        parent::setUp();
        $this->chicken = new MenuDish($this->course, null, 'Chicken', null, [], [], 0);
        Iter\apply(
            [$this->chicken, new MenuDish($this->course, null, 'Grilled fish', null, [], [], 1), new MenuDish($this->course, null, 'Beef', null, [], [], 2)],
            static fn (object $dish) => self::em()->persist($dish),
        );
        self::em()->flush();
    }

    #[Test]
    public function guestsWaitingForAChoiceAreCountedOnceAndMoveOnAsEachChoiceIsMade(): void
    {
        $this->picksChicken('Adaeze Obi', 'Bola Ade');
        $this->arrive(...self::GUESTS);
        $this->fire();
        self::assertSame(['served' => 0, 'choice' => 0, 'toServe' => 5, 'onTray' => 0, 'kitchen' => 0, 'owed' => 0], $this->line());

        $this->itemState('chicken', 'runOut');
        self::assertSame(['served' => 0, 'choice' => 2, 'toServe' => 3, 'onTray' => 0, 'kitchen' => 0, 'owed' => 0], $this->line(), 'two guests');

        $this->replace('beef', 'Adaeze Obi');
        self::assertSame(['served' => 0, 'choice' => 1, 'toServe' => 4, 'onTray' => 0, 'kitchen' => 0, 'owed' => 0], $this->line(), 'one guest, the other to serve');

        $this->itemState('grilled fish', 'preparing');
        $this->replace('grilled fish', 'Bola Ade');
        self::assertSame(['served' => 0, 'choice' => 0, 'toServe' => 4, 'onTray' => 0, 'kitchen' => 1, 'owed' => 0], $this->line(), 'a Preparing replacement waits on the kitchen');
    }

    #[Test]
    public function markAvailableAgainTakesTheCountAway(): void
    {
        $this->picksChicken('Adaeze Obi');
        $this->arrive(...self::GUESTS);
        $this->fire();
        $this->itemState('chicken', 'runOut');
        self::assertSame([1, 4], [$this->line()['choice'], $this->line()['toServe']]);

        $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'chicken', 'expected' => null]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([0, 5], [$this->line()['choice'], $this->line()['toServe']]);
    }

    #[Test]
    public function waitingOnTheKitchenCountsOnlyAPreparingHold(): void
    {
        $this->picksChicken('Adaeze Obi');
        $this->arrive(...self::GUESTS);
        $this->fire();
        $this->itemState('plantain', 'preparing');
        self::assertSame([0, 5], [$this->line()['choice'], $this->line()['kitchen']]);

        $this->itemState('chicken', 'runOut');
        self::assertSame(['served' => 0, 'choice' => 1, 'toServe' => 0, 'onTray' => 0, 'kitchen' => 4, 'owed' => 0], $this->line(), 'held on both, she waits for the choice');
    }

    #[Test]
    public function aGuestWhoTookWhatsReadyNowIsStillOnlyWaitingForAChoice(): void
    {
        $this->picksChicken('Adaeze Obi');
        $this->arrive(...self::GUESTS);
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->put('/plates/' . Type\string()->coerce($this->orderOf('Adaeze Obi')['id']) . '/choice', ['choice' => 'whatsReadyNow']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::assertSame(['served' => 0, 'choice' => 1, 'toServe' => 4, 'onTray' => 0, 'kitchen' => 0, 'owed' => 0], $this->line());
    }

    #[Test]
    public function aTableIsOfferedWhileNextCanTakeAPlateFromIt(): void
    {
        $this->picksChicken('Adaeze Obi');
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        self::assertSame([false, 0], [$this->place()['offered'], $this->place()['toServe']], 'held for the choice');

        $this->put('/plates/' . Type\string()->coerce($this->orderOf('Adaeze Obi')['id']) . '/choice', ['choice' => 'whatsReadyNow']);
        self::assertSame([true, 0, 1], [$this->place()['offered'], $this->place()['toServe'], $this->line()['choice']], 'Up next stays with the table Next offers');
        $this->startTray();
    }

    #[Test]
    public function aPlateOnAStartedTrayLeavesTheTraysCountAndTheWaitersPlates(): void
    {
        $bisi = $this->waiter('bisi@ire.events', 'Bisi Waiter');
        $this->picksChicken('Adaeze Obi');
        $this->arrive(...self::GUESTS);
        $this->fire();
        $this->caller = $bisi;
        $this->startTray();
        $this->caller = $this->owner;
        $before = $this->line();
        $this->itemState('chicken', 'runOut');
        $after = $this->line();

        self::assertSame(1, $after['choice']);
        self::assertSame($before['onTray'] - 1, $after['onTray']);
        self::assertSame(5, $after['served'] + $after['choice'] + $after['toServe'] + $after['onTray'] + $after['kitchen'], 'the line adds up to due');
        self::assertSame($after['onTray'], Type\mixed_dict()->coerce($this->personOnTheSection('Bisi Waiter')['tray'])['plates']);
    }

    #[Test]
    public function aPlateOnATrayWithItsRunOutItemToFollowStaysInTheWaitersPlates(): void
    {
        $bisi = $this->waiter('bisi@ire.events', 'Bisi Waiter');
        $this->picksChicken('Adaeze Obi');
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->put('/plates/' . Type\string()->coerce($this->orderOf('Adaeze Obi')['id']) . '/choice', ['choice' => 'whatsReadyNow']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->caller = $bisi;
        $this->startTray();
        $this->caller = $this->owner;

        self::assertSame(1, Type\mixed_dict()->coerce($this->personOnTheSection('Bisi Waiter')['tray'])['plates'], 'the plate is on the tray, without the chicken');
        self::assertSame([1, 0], [$this->line()['choice'], $this->line()['onTray']], 'its guest still waits for the choice');
    }

    #[Test]
    public function anOwedPlateHeldForAChoiceLeavesOwedAndComesBackWithItsFirstOwedTime(): void
    {
        $table2 = $this->tableIn($this->section, 'Table 2');
        $this->seat('Femi Ojo', $table2, 1);
        self::em()->flush();
        $this->picksChicken('Adaeze Obi', 'Bola Ade');
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Femi Ojo');
        $this->fire();
        $tray = $this->startTray();
        $this->itemState('chicken', 'runOut');
        $this->serveTray($tray, ['Adaeze Obi' => ['chicken', 'plantain'], 'Bola Ade' => ['chicken']]);
        self::assertSame([['bringAfter', ['chicken', 'plantain']]], $this->owedOf('Adaeze Obi'));
        self::assertSame([['bringAfter', ['chicken']]], $this->owedOf('Bola Ade'));
        self::assertSame(['served' => 2, 'choice' => 2, 'toServe' => 0, 'onTray' => 0, 'kitchen' => 0, 'owed' => 0], $this->line(), 'every owed plate held: no Owed tag');
        self::assertNull($this->place()['owedSince']);

        self::mockTime(new DateTimeImmutable('2027-03-06T19:05:00Z'));
        $this->fire(null, $table2);
        $this->serveTray($this->startTray(self::keyOf($table2)), ['Femi Ojo' => ['plantain']]);
        $later = $this->place(self::keyOf($table2))['owedSince'];
        self::assertSame(1, $this->place(self::keyOf($table2))['owed']);

        self::mockTime(new DateTimeImmutable('2027-03-06T19:10:00Z'));
        $this->replace('beef', 'Bola Ade');
        $place = $this->place();
        self::assertSame([1, 1], [$this->line()['choice'], $place['owed']], 'one held, the other owed: the tag shows for the other');
        self::assertSame('2027-03-06T19:00:00.000+00:00', $place['owedSince']);
        self::assertLessThan($later, $place['owedSince'], 'owed first, so Next takes it before Table 2');

        $this->replace('beef', 'Adaeze Obi');
        self::assertSame([0, 2], [$this->line()['choice'], $this->line()['owed']]);
    }

    #[Test]
    public function aRowAndABlockOfSingleSeatsCountTheirOwnGuests(): void
    {
        $row = new SeatingRow($this->plan, 'Row A', NameNormaliser::key('Row A'), 0, 0, null);
        $row->setSection($this->section);
        self::em()->persist($row);
        $seats = Vec\map(Vec\range(1, 3), function (int $number): SeatingSeat {
            $seat = new SeatingSeat($this->plan, 'S' . $number, NameNormaliser::key('S' . $number), 0, 0, null);
            $seat->setSection($this->section);
            self::em()->persist($seat);

            return $seat;
        });

        foreach ([['Ngozi Row', $row, 1], ['Musa Row', $row, 2], ['Seat One', $seats[0], 1], ['Seat Two', $seats[1], 1], ['Seat Three', $seats[2], 1]] as [$name, $place, $at]) {
            $guest = Guest::listed($this->event, $name, NameNormaliser::key($name), null, null, $this->owner, 'link-' . NameNormaliser::key($name), 'S' . Iter\count($this->guests));
            self::em()->persist($guest);
            self::em()->persist(new SeatAssignment($guest, $place, $at));
            $this->guests[$name] = $guest;
        }

        self::em()->flush();
        $this->picksChicken('Ngozi Row', 'Seat One', 'Seat Three');
        $this->arrive('Ngozi Row', 'Musa Row', 'Seat One', 'Seat Two', 'Seat Three');
        $rowKey = 'row:' . $row->getId()->toRfc4122();
        $blockKey = 'block:' . $this->section->getId()->toRfc4122() . ':1';
        $this->fireAt($this->course, $rowKey);
        $this->fireAt($this->course, $blockKey);
        $this->itemState('chicken', 'runOut');

        self::assertSame([1, 1], [$this->line($rowKey)['choice'], $this->line($rowKey)['toServe']]);
        self::assertSame([2, 1], [$this->line($blockKey)['choice'], $this->line($blockKey)['toServe']]);
    }

    private function picksChicken(string ...$names): void
    {
        foreach ($names as $name) {
            $this->picks($this->chicken->getId()->toRfc4122(), $this->guests[$name]);
        }
    }

    private function replace(?string $with, string $guest): void
    {
        $this->post('/course/' . $this->courseId() . '/items/replacements', ['item' => 'chicken', 'with' => $with, 'guest' => $this->guests[$guest]->getId()->toRfc4122(), 'expected' => null]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /**
     * @param array<array-key, mixed>     $tray
     * @param array<string, list<string>> $after items marked Bring after, by guest; the rest On
     */
    private function serveTray(array $tray, array $after): void
    {
        $trayId = Type\string()->coerce($tray['id']);
        $names = Dict\from_entries(Vec\map(Vec\keys($after), fn (string $name): array => [$this->guests[$name]->getId()->toRfc4122(), $name]));
        $items = [];

        foreach (Type\vec(Type\mixed_dict())->coerce($this->read()['tables']) as $table) {
            foreach (Type\vec(Type\mixed_dict())->coerce($table['guests']) as $guest) {
                $name = $names[Type\string()->coerce($guest['id'])] ?? null;

                if (null !== $name) {
                    $items[Type\string()->coerce(Type\mixed_dict()->coerce($guest['order'])['id'])] = $after[$name];
                }
            }
        }

        foreach (self::marksOf($tray) as $one) {
            $late = Iter\contains($items[$one['plateId']] ?? [], $one['item']);
            $this->put('/trays/' . $trayId . '/marks', ['plateId' => $one['plateId'], 'item' => $one['item'], 'mark' => $late ? 'bringAfter' : 'on']);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }

        foreach (['/check', '/take-to-table', '/all-served'] as $step) {
            $this->post('/trays/' . $trayId . $step);
            self::assertSame(200, $this->statusCode(), $step . Json\encode($this->last()));
        }
    }

    /** @return list<list<mixed>> each owed plate: why, and its items */
    private function owedOf(string $name): array
    {
        return Vec\map(Type\vec(Type\mixed_dict())->coerce($this->orderOf($name)['owed']), static fn (array $one): array => [$one['owedReason'], Vec\sort(self::itemKeys($one))]);
    }

    /** @return array<array-key, mixed> */
    private function sectionOnQueue(): array
    {
        $body = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/queues');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Iter\search(Type\vec(Type\mixed_dict())->coerce($body['sections']), fn (array $one): bool => $one['id'] === $this->section->getId()->toRfc4122()) ?? self::fail('no Section A');
    }

    /** @return array<array-key, mixed> */
    private function place(?string $key = null): array
    {
        $key ??= $this->tableKey();

        return Iter\search(Type\vec(Type\mixed_dict())->coerce($this->sectionOnQueue()['places']), static fn (array $one): bool => $one['key'] === $key) ?? self::fail('no place ' . $key);
    }

    /** @return array{served: int, choice: int, toServe: int, onTray: int, kitchen: int, owed: int} in the line's order */
    private function line(?string $key = null): array
    {
        $place = $this->place($key);
        $course = Type\dict(Type\string(), Type\int())->coerce($place['course']);

        return [
            'served' => $course['served'],
            'choice' => $course['choice'],
            'toServe' => Type\int()->coerce($place['toServe']),
            'onTray' => $course['onTray'],
            'kitchen' => $course['kitchen'],
            'owed' => Type\int()->coerce($place['owed']),
        ];
    }

    /** @return array<array-key, mixed> */
    private function personOnTheSection(string $name): array
    {
        return Iter\search(Type\vec(Type\mixed_dict())->coerce($this->sectionOnQueue()['people']), static fn (array $one): bool => $one['name'] === $name) ?? self::fail('nobody called ' . $name);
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
