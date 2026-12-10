<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Staff\Model\StaffDetails;
use App\Domain\Staff\StaffRoster;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\MenuChoiceOption;
use App\Entity\MenuDish;
use App\Entity\MenuDishChoice;
use App\Entity\MenuDishVariant;
use App\Entity\SeatingSection;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\NeedKind;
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

/** sc-59384: an item run out for the event, who waits for a choice on it, and what a person chooses for them instead. */
final class RunOutTest extends ServiceTestCase
{
    use StoresMealAnswers;

    private MenuDish $chicken;

    private MenuDish $fish;

    private MenuDish $beef;

    private MenuDish $suya;

    protected function setUp(): void
    {
        parent::setUp();
        $this->chicken = new MenuDish($this->course, null, 'Chicken', null, [], [], 0);
        $this->fish = new MenuDish($this->course, null, 'Grilled fish', null, ['fish'], [], 1);
        $this->beef = new MenuDish($this->course, null, 'Beef', null, [], [], 2);
        $this->suya = new MenuDish($this->course, null, 'Suya', null, null, [], 3);
        Iter\apply([$this->chicken, $this->fish, $this->beef, $this->suya], static fn (object $row) => self::em()->persist($row));
        self::em()->flush();

        foreach (self::GUESTS as $name) {
            $this->picks($this->chicken->getId()->toRfc4122(), $this->guests[$name]);
        }
    }

    #[Test]
    public function runOutIsAThirdStateMarkedOnceAndReadyPreparingAndASecondRunOutAreRefusedNamingWho(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();

        $this->itemState('chicken', 'runOut', 5);
        self::assertSame(422, $this->statusCode(), 'no time with Run out');

        $this->itemState('chicken', 'runOut');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $item = $this->item('chicken');
        self::assertSame(['runOut', null, null], [$item['state'], $item['readyIn'], $item['preparingSince']]);
        self::assertSame(['at' => '2027-03-06T19:00:00.000+00:00', 'by' => $this->owner->getId()->toRfc4122(), 'availableAt' => null, 'availableBy' => null], $item['runOut']);

        foreach (['ready', 'preparing', 'runOut'] as $state) {
            $this->put('/course/' . $this->courseId() . '/items', ['item' => 'chicken', 'state' => $state, 'expected' => ['item' => 'runOut']]);
            $this->assertRefused(409, ErrorCode::ItemRunOut->type());
            self::assertSame(['id' => $this->owner->getId()->toRfc4122(), 'name' => 'Ifeoma Nduka'], Type\mixed_dict()->coerce(Type\mixed_dict()->coerce($this->last()['runOut'])['by']), $state);
        }

        $this->put('/course/' . $this->courseId() . '/items', ['item' => 'chicken', 'state' => 'runOut', 'expected' => ['item' => 'ready']]);
        $this->assertRefused(409, ErrorCode::ItemRunOut->type());
        self::assertSame('runOut', $this->item('chicken')['state'], 'a disher who saw it Ready raises it no second time');
    }

    #[Test]
    public function aGuestWaitingForAChoiceIsHeldCountedOnceAndTheLeadIsAlerted(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');

        $order = $this->orderOf('Adaeze Obi');
        self::assertSame([true, ['chicken'], ['chicken']], [$order['held'], $order['holding'], $order['waitingForChoice']]);
        self::assertSame(2, Type\mixed_dict()->coerce($this->read()['counts'])['choice']);
        self::assertSame(2, $this->item('chicken')['waiting']);

        $this->post('/course/' . $this->courseId() . '/trays', ['table' => $this->tableKey()]);
        $this->assertRefused(409, ErrorCode::TableNothingToServe->type());

        $summary = $this->summary();
        self::assertSame(['due' => 2, 'choice' => 2, 'kitchen' => 0, 'toServe' => 0], Dict\select_keys(Type\mixed_dict()->coerce($summary['counts']), ['due', 'choice', 'kitchen', 'toServe']));
        $line = Iter\search(Type\vec(Type\mixed_dict())->coerce($summary['kitchen']), static fn (array $one): bool => 'chicken' === $one['key']) ?? self::fail('no kitchen line');
        self::assertSame(['runOut', 2, null], [$line['state'], $line['waiting'], $line['course']]);
        self::assertSame(['kind' => 'runOut', 'waiting' => 2, 'item' => ['key' => 'chicken', 'name' => 'Chicken']], Dict\select_keys($this->runOutAlert() ?? self::fail('no alert'), ['kind', 'waiting', 'item']));
    }

    #[Test]
    public function serveASubstituteChangesEveryoneWithNoFlagAndStandsForGuestsStillToCome(): void
    {
        $this->flag('Adaeze Obi', ['peanuts']);
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $raised = $this->runOutAlert()['id'] ?? self::fail('no alert');

        $panel = $this->panel('chicken');
        self::assertSame([['grilled fish', 1], ['beef', 1], ['suya', 1], ['jollof rice', 0], ['plantain', 0]], Vec\map(Type\vec(Type\mixed_dict())->coerce($panel['choices']), static fn (array $one): array => [$one['key'], $one['covers']]), 'an item already on the plate covers nobody');

        $body = $this->replace('chicken', 'grilled fish');
        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertSame(1, $body['changed']);
        self::assertSame(['grilled fish', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Bola Ade')));
        self::assertSame(['chicken'], $this->orderOf('Adaeze Obi')['waitingForChoice'], 'a flagged guest is never covered');
        self::assertSame('grilled fish', Type\mixed_dict()->coerce($this->item('chicken')['standing'])['with']);

        $this->arrive('Chidi Eze');
        self::assertSame(['grilled fish', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Chidi Eze')), 'a late arrival gets the standing choice at once');
        self::assertSame($raised, $this->runOutAlert()['id'] ?? null, 'and raises no alert');

        $this->flag('Dayo Ola', ['peanuts']);
        self::mockTime(new DateTimeImmutable('2027-03-06T19:05:00Z'));
        $this->arrive('Dayo Ola');
        self::assertSame(['chicken'], $this->orderOf('Dayo Ola')['waitingForChoice']);
        self::assertNotSame($raised, $this->runOutAlert()['id'] ?? null, 'a flagged late arrival raises it again');
        self::assertSame(2, $this->runOutAlert()['waiting'] ?? null);

        $this->replace('chicken', 'beef');
        $this->arrive('Ese Ugo');
        self::assertSame(['beef', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Ese Ugo')), 'a later bulk choice replaces the standing one');
        self::assertSame(['grilled fish', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Bola Ade')), 'guests already changed keep theirs');
    }

    #[Test]
    public function aBulkChoiceThatChangesNobodyNowStillStands(): void
    {
        $this->flag('Adaeze Obi', ['peanuts']);
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'runOut');

        self::assertSame(0, $this->replace('chicken', 'beef')['changed']);
        self::assertSame('beef', Type\mixed_dict()->coerce($this->panel('chicken')['standing'])['with']);
    }

    #[Test]
    public function chooseForAGuestRefusesAConflictByAnAllergenAndByAllergensNotStatedAndAnItemOnThePlate(): void
    {
        $this->flag('Adaeze Obi', ['fish']);
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'runOut');

        $row = Type\vec(Type\mixed_dict())->coerce($this->panel('chicken')['waiting'])[0];
        self::assertSame(['grilled fish' => ['why' => 'allergen', 'flag' => 'fish'], 'suya' => ['why' => 'notStated'], 'jollof rice' => ['why' => 'notStated'], 'plantain' => ['why' => 'notStated']], $row['refused']);
        self::assertSame(['Adaeze Obi', 'Table 1', '1'], [$row['name'], Type\mixed_dict()->coerce($row['table'])['name'], $row['seat']]);

        foreach (['grilled fish', 'suya'] as $with) {
            $this->replace('chicken', $with, 'Adaeze Obi');
            $this->assertRefused(409, ErrorCode::ItemNotForGuest->type());
            self::assertStringNotContainsString('fish', Json\encode($this->last()), 'the refusal names no flag');
        }

        $this->replace('chicken', 'jollof rice', 'Adaeze Obi');
        self::assertSame(422, $this->statusCode(), 'an item already on the plate');
        self::assertSame(['chicken'], $this->orderOf('Adaeze Obi')['waitingForChoice'], 'nothing changed');

        $this->replace('chicken', 'beef', 'Adaeze Obi');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['beef', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Adaeze Obi')));
        self::assertSame([['item' => 'chicken', 'with' => 'beef', 'withName' => 'Beef']], Vec\map(Type\vec(Type\mixed_dict())->coerce($this->orderOf('Adaeze Obi')['replacements']), static fn (array $one): array => Dict\select_keys($one, ['item', 'with', 'withName'])));
    }

    #[Test]
    public function anOtherAllergyAndADietRefuseNothing(): void
    {
        $by = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(GuestNeedsRecord::class)->write($this->guests['Adaeze Obi'], new GuestNeeds([NeedKind::Allergen->value => [NeedKind::OTHER], NeedKind::Diet->value => ['vegan']], [NeedKind::Allergen->value => 'kiwi'], null), $by);
        self::em()->flush();
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'runOut');

        self::assertSame([], Type\vec(Type\mixed_dict())->coerce($this->panel('chicken')['waiting'])[0]['refused']);
    }

    #[Test]
    public function whatAnItemContainsComesFromWhereTheMenuSaysItComesFrom(): void
    {
        $rice = new MenuDish($this->course, null, 'Coconut rice', null, ['sesame'], [], 4);
        $big = new MenuDishVariant($rice, 'Large', false, ['milk'], [], null, 0);
        $small = new MenuDishVariant($rice, 'Small', false, ['eggs'], [], null, 1);
        $side = new MenuDishChoice($rice, 'And a side?', 1, true, 0);
        $moimoi = new MenuChoiceOption($side, 'Moi moi', ['eggs'], 0);
        $rice->listItems([['kind' => 'fixed', 'name' => 'Coconut rice'], ['kind' => 'variants'], ['kind' => 'choice', 'choiceId' => $side->getId()->toRfc4122()], ['kind' => 'fixed', 'name' => 'Beef']]);
        Iter\apply([$rice, $big, $small, $side, $moimoi], static fn (object $row) => self::em()->persist($row));
        self::em()->flush();
        $this->flag('Adaeze Obi', ['milk', 'eggs', 'sesame', 'fish']);
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'runOut');

        $refused = Type\dict(Type\string(), Type\mixed_dict())->coerce(Type\vec(Type\mixed_dict())->coerce($this->panel('chicken')['waiting'])[0]['refused']);
        self::assertSame(['allergen', 'eggs'], [$refused['coconut rice']['why'], $refused['coconut rice']['flag']], 'a dish with variants: every variant’s together, not its own sesame');
        self::assertSame('milk', $refused['large']['flag'], 'a variant: its own');
        self::assertSame('eggs', $refused['small']['flag']);
        self::assertSame('eggs', $refused['moi moi']['flag'], 'an option: its own');
        self::assertSame('eggs', $refused['beef']['flag'], 'a name in two dishes: both together');
        self::assertSame(['why' => 'notStated'], $refused['suya'], 'a dish with nothing stated');
    }

    #[Test]
    public function whatsReadyNowLeavesTheItemToFollowOwedTheReplacementAndServeWithoutEndsAnOwedPlate(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');

        foreach (['Adaeze Obi', 'Bola Ade'] as $name) {
            $this->put('/plates/' . Type\string()->coerce($this->orderOf($name)['id']) . '/choice', ['choice' => 'whatsReadyNow']);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }

        $tray = $this->startTray();
        $this->toTheTable($tray);
        $this->post('/trays/' . Type\string()->coerce($tray['id']) . '/all-served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::assertSame([['toFollow', ['chicken']]], Vec\map($this->owed('Adaeze Obi'), static fn (array $one): array => [$one['owedReason'], self::itemKeys($one)]));
        self::assertSame(['chicken'], $this->orderOf('Adaeze Obi')['waitingForChoice'], 'an owed item waits too');

        $this->replace('chicken', 'beef', 'Adaeze Obi');
        self::assertSame([['toFollow', ['beef']]], Vec\map($this->owed('Adaeze Obi'), static fn (array $one): array => [$one['owedReason'], self::itemKeys($one)]));

        $this->replace('chicken', null);
        self::assertSame([], $this->owed('Bola Ade'), 'an owed plate left with nothing is no longer owed');
        self::assertSame([['item' => 'chicken', 'with' => null]], Vec\map(Type\vec(Type\mixed_dict())->coerce($this->orderOf('Bola Ade')['replacements']), static fn (array $one): array => Dict\select_keys($one, ['item', 'with'])));
        self::assertNull($this->runOutAlert(), 'the alert leaves once nobody waits');
    }

    #[Test]
    public function aReplacementTakesItsPlaceUnmarkedOnAnUncheckedPlateAndAChoiceIsRefusedFromDishing(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $plate = Type\string()->coerce($this->orderOf('Adaeze Obi')['id']);
        $this->itemState('chicken', 'runOut');
        $this->put('/trays/' . Type\string()->coerce($tray['id']) . '/marks', ['plateId' => $plate, 'item' => 'chicken', 'mark' => 'notOn']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['chicken'], $this->orderOf('Adaeze Obi')['waitingForChoice'], 'Not on is still waiting');

        $this->replace('chicken', 'grilled fish', 'Adaeze Obi');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $onTray = self::trayOf($this->read(), Type\string()->coerce($tray['id']));
        self::assertContains([$plate, 'grilled fish'], Vec\map(self::marksOf($onTray), static fn (array $one): array => [$one['plateId'], $one['item']]));
        self::assertNotContains([$plate, 'chicken'], Vec\map(self::marksOf($onTray), static fn (array $one): array => [$one['plateId'], $one['item']]));

        $this->replace('chicken', 'beef', 'Adaeze Obi');
        $this->assertRefused(409, ErrorCode::PlateStageInvalid->type());
    }

    #[Test]
    public function aChoiceIsMadeAgainAtToServeAndTheLastOneStands(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'runOut');

        $this->replace('chicken', 'beef', 'Adaeze Obi');
        $this->replace('chicken', null, 'Adaeze Obi');
        self::assertSame(['jollof rice', 'plantain'], self::itemKeys($this->orderOf('Adaeze Obi')));
        $this->replace('chicken', 'grilled fish', 'Adaeze Obi');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['jollof rice', 'plantain', 'grilled fish'], self::itemKeys($this->orderOf('Adaeze Obi')));

        $changed = Type\vec(Type\mixed_dict())->coerce($this->panel('chicken')['changed']);
        self::assertSame([['Adaeze Obi', 'grilled fish', true]], Vec\map($changed, static fn (array $one): array => [$one['name'], $one['with'], $one['canChoose']]));
    }

    #[Test]
    public function bringAfterOnARunOutItemPassesTheCheckAndOwesWhateverIsChosen(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $trayId = Type\string()->coerce($tray['id']);
        $this->itemState('chicken', 'runOut');

        foreach (self::marksOf($tray) as $one) {
            $this->put('/trays/' . $trayId . '/marks', ['plateId' => $one['plateId'], 'item' => $one['item'], 'mark' => 'chicken' === $one['item'] ? 'bringAfter' : 'on']);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }

        foreach (['/check', '/take-to-table', '/all-served'] as $step) {
            $this->post('/trays/' . $trayId . $step);
            self::assertSame(200, $this->statusCode(), $step . Json\encode($this->last()));
        }

        self::assertSame([['bringAfter', ['chicken']]], Vec\map($this->owed('Adaeze Obi'), static fn (array $one): array => [$one['owedReason'], self::itemKeys($one)]));
        $this->replace('chicken', 'beef', 'Adaeze Obi');
        self::assertSame([['bringAfter', ['beef']]], Vec\map($this->owed('Adaeze Obi'), static fn (array $one): array => [$one['owedReason'], self::itemKeys($one)]));
    }

    #[Test]
    public function anItemMarkedOnBeforeItRanOutIsKept(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $this->markAll($tray, 'on');
        $this->itemState('chicken', 'runOut');

        self::assertSame([], $this->orderOf('Adaeze Obi')['waitingForChoice']);
        self::assertNull($this->runOutAlert());
    }

    #[Test]
    public function markAvailableAgainGivesTheItemBackEndsTheStandingChoiceAndHasNoUndo(): void
    {
        $this->flag('Adaeze Obi', ['peanuts']);
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->replace('chicken', 'beef');

        $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'chicken', 'expected' => null]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $order = $this->orderOf('Adaeze Obi');
        self::assertSame([false, [], ['chicken', 'jollof rice', 'plantain']], [$order['held'], $order['waitingForChoice'], self::itemKeys($order)]);
        self::assertSame(['beef', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Bola Ade')), 'guests already changed keep theirs');
        $item = $this->item('chicken');
        self::assertSame(['ready', null], [$item['state'], $item['standing']]);
        self::assertSame($this->owner->getId()->toRfc4122(), Type\vec(Type\mixed_dict())->coerce($item['runOuts'])[0]['availableBy']);

        $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'chicken', 'expected' => null]);
        $this->assertRefused(409, ErrorCode::ItemNotRunOut->type());
        $this->replace('chicken', 'beef');
        $this->assertRefused(409, ErrorCode::ItemNotRunOut->type());

        $this->post('/undo', ['subject' => Type\string()->coerce($item['id']), 'expected' => ['item' => 'ready']]);
        self::assertSame(409, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('ready', $this->item('chicken')['state']);

        $this->itemState('chicken', 'runOut');
        self::assertNull(Type\mixed_dict()->coerce($this->panel('chicken'))['standing'], 'run out again starts over, with no standing choice');
    }

    #[Test]
    public function aChoiceNamingAnItemNotOfTheCourseARunOutItemOrAGuestItNeverReachedIsRefused(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->itemState('beef', 'runOut');

        foreach (['pounded yam', 'beef', 'chicken'] as $with) {
            $this->replace('chicken', $with, 'Adaeze Obi');
            self::assertSame(422, $this->statusCode(), $with);
        }

        $this->replace('chicken', 'grilled fish', 'Bola Ade');
        self::assertSame(422, $this->statusCode(), 'Bola hasn’t arrived, so the item never reached her');

        $this->replace('pounded yam', 'beef', 'Adaeze Obi');
        self::assertSame(422, $this->statusCode(), 'a run-out item that isn’t one of the course’s');
        $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'pounded yam', 'expected' => null]);
        self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function aKeptBringAfterOnAnItemAReplacementHasTakenThePlaceOfIsRefusedAsRunOut(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $plate = Type\string()->coerce($this->orderOf('Adaeze Obi')['id']);
        $this->itemState('chicken', 'runOut');
        $this->replace('chicken', 'beef', 'Adaeze Obi');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->put('/trays/' . Type\string()->coerce($tray['id']) . '/marks', ['plateId' => $plate, 'item' => 'chicken', 'mark' => 'bringAfter']);
        $this->assertRefused(409, ErrorCode::ServiceChanged->type());
        self::assertSame([['item' => 'chicken', 'state' => 'runOut']], Vec\map(Type\vec(Type\mixed_dict())->coerce($this->last()['changed']), static fn (array $one): array => Dict\select_keys($one, ['item', 'state'])));
        $onTray = self::trayOf($this->read(), Type\string()->coerce($tray['id']));
        self::assertContains([$plate, 'beef'], Vec\map(self::marksOf($onTray), static fn (array $one): array => [$one['plateId'], $one['item']]), 'the replacement stays at its stop');
    }

    #[Test]
    public function aWaiterMayNotRunOutChooseOrReadThePanel(): void
    {
        $bisi = $this->waiter('bisi@ire.events', 'Bisi Waiter');
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->caller = $bisi;

        $this->itemState('chicken', 'runOut');
        self::assertSame(403, $this->statusCode(), 'Can work the floor is no station');
        $this->caller = $this->owner;
        $this->itemState('chicken', 'runOut');
        $this->caller = $bisi;

        $this->replace('chicken', 'beef');
        self::assertSame(403, $this->statusCode());
        $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/course/' . $this->courseId() . '/items/choices?item=chicken');
        self::assertSame(403, $this->statusCode());
        $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'chicken', 'expected' => null]);
        self::assertSame(403, $this->statusCode());
        self::assertSame('runOut', $this->itemAs($this->owner, 'chicken')['state']);
    }

    /** @return array<array-key, mixed> */
    private function item(string $key): array
    {
        $items = Type\vec(Type\mixed_dict())->coerce($this->read()['items']);

        return Iter\search($items, static fn (array $item): bool => $item['key'] === $key) ?? self::fail('no item ' . $key);
    }

    /** @return array<array-key, mixed> */
    private function itemAs(User $user, string $key): array
    {
        $caller = $this->caller;
        $this->caller = $user;
        $item = $this->item($key);
        $this->caller = $caller;

        return $item;
    }

    /** @return list<array<array-key, mixed>> */
    private function owed(string $name): array
    {
        return Type\vec(Type\mixed_dict())->coerce($this->orderOf($name)['owed']);
    }

    /** @return array<array-key, mixed> */
    private function replace(string $item, ?string $with, ?string $guest = null): array
    {
        return $this->post('/course/' . $this->courseId() . '/items/replacements', ['item' => $item, 'with' => $with, 'guest' => null === $guest ? null : $this->guests[$guest]->getId()->toRfc4122(), 'expected' => null]);
    }

    /** @return array<array-key, mixed> */
    private function panel(string $item): array
    {
        $body = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/course/' . $this->courseId() . '/items/choices?item=' . \rawurlencode($item));
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return $body;
    }

    /** @return array<array-key, mixed> */
    private function summary(): array
    {
        $body = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/how-its-going');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return $body;
    }

    /** @return ?array<array-key, mixed> */
    private function runOutAlert(): ?array
    {
        return Iter\search(Type\vec(Type\mixed_dict())->coerce($this->summary()['alerts']), static fn (array $one): bool => 'runOut' === $one['kind']);
    }

    /** @param list<string> $allergens */
    private function flag(string $name, array $allergens): void
    {
        $by = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $guest = self::em()->find(Guest::class, $this->guests[$name]->getId()) ?? self::fail('no guest ' . $name);
        self::service(GuestNeedsRecord::class)->write($guest, new GuestNeeds([NeedKind::Allergen->value => $allergens], [], null), $by);
        self::em()->flush();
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
        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/people', ['address' => $address, 'role' => 'can_work_floor']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return self::em()->find(User::class, $user->getId()) ?? self::fail('no waiter');
    }
}
