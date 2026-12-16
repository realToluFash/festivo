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
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\MenuDishChoice;
use App\Entity\MenuDishVariant;
use App\Entity\SeatingSection;
use App\Entity\StaffItemStation;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\MealAnswerKind;
use App\Enum\NeedKind;
use App\Enum\StationKind;
use App\Locale\NameNormaliser;
use App\Repository\EmailAddressRepository;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Fixtures\Service\AppliedPatch;
use App\Tests\Traits\StoresMealAnswers;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Mercure\Update;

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

        self::assertSame(0, $this->queueKitchen(), 'the queue counts a wait for a choice as How it\'s going does, not on the kitchen');

        $this->replace('chicken', 'beef', 'Bola Ade');
        $this->itemState('beef', 'preparing');
        self::assertSame(1, $this->queueKitchen(), 'a guest held on a Preparing item still waits on the kitchen');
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
    public function runningOutOfTheStandingSubstituteIsAcceptedAndEndsTheStandingChoice(): void
    {
        $this->flag('Adaeze Obi', ['peanuts']);
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->replace('chicken', 'beef');
        $raised = $this->alertOn('chicken')['id'] ?? self::fail('no alert');

        $this->itemState('beef', 'runOut');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('runOut', $this->item('beef')['state']);
        self::assertNull($this->item('chicken')['standing'], 'running out of Beef ends Serve Beef');
        self::assertNotContains('beef', Vec\map(Type\vec(Type\mixed_dict())->coerce($this->panel('chicken')['choices']), static fn (array $one): mixed => $one['key']));
        self::assertSame(['beef'], $this->orderOf('Bola Ade')['waitingForChoice'], 'a guest already changed to Beef keeps it and waits on it');
        self::assertSame(1, $this->alertOn('beef')['waiting'] ?? null);

        self::mockTime(new DateTimeImmutable('2027-03-06T19:05:00Z'));
        $this->arrive('Chidi Eze');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['chicken'], $this->orderOf('Chidi Eze')['waitingForChoice'], 'a late arrival waits for a choice');
        self::assertNotSame($raised, $this->alertOn('chicken')['id'] ?? null, 'and raises the alert again');

        $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'beef', 'expected' => null]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertNull($this->item('chicken')['standing'], 'Mark available again on Beef leaves it ended');
    }

    #[Test]
    public function aStandingServeWithoutOutlastsAnotherItemRunningOut(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->replace('chicken', null);

        $this->itemState('beef', 'runOut');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $standing = Type\mixed_dict()->coerce($this->item('chicken')['standing']);
        self::assertSame([null, false], [$standing['with'], $standing['ask']]);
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
    public function runOutAgainListsOnlyTheGuestsChangedSinceAndAnEarlierReplacementIsFinal(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Chidi Eze');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->replace('chicken', 'beef', 'Adaeze Obi');
        $this->replace('chicken', 'beef', 'Bola Ade');
        self::assertSame(['Adaeze Obi', 'Bola Ade'], $this->changed('chicken'));

        self::mockTime(new DateTimeImmutable('2027-03-06T19:05:00Z'));
        $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'chicken', 'expected' => null]);
        self::mockTime(new DateTimeImmutable('2027-03-06T19:10:00Z'));
        $this->itemState('chicken', 'runOut');
        self::assertSame([], $this->changed('chicken'), 'nobody is changed yet in this run-out');

        foreach (['grilled fish', null] as $with) {
            $this->replace('chicken', $with, 'Adaeze Obi');
            self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
        }

        self::assertSame(['beef', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Adaeze Obi')), 'nothing changed');

        $this->replace('chicken', 'grilled fish');
        self::assertSame(1, $this->last()['changed'], 'a bulk choice reaches only the guest waiting now');
        self::assertSame(['Chidi Eze'], $this->changed('chicken'));
        self::assertSame(['beef', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Bola Ade')), 'guests changed earlier keep theirs');

        $this->replace('chicken', 'beef', 'Chidi Eze');
        self::assertSame(200, $this->statusCode(), 'a choice of this run-out is made again ' . Json\encode($this->last()));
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
    public function runOutHasNoUndo(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $item = $this->item('chicken');

        $this->post('/undo', ['subject' => Type\string()->coerce($item['id']), 'expected' => ['item' => 'runOut']]);
        $this->assertRefused(409, ErrorCode::Conflict->type());
        self::assertSame('runOut', $this->item('chicken')['state']);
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
    public function aKeptBringAfterOnAnItemAReplacementHasTakenThePlaceOfNamesThePlateAndWhatWasServedInstead(): void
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
        self::assertSame(
            [['plateId' => $plate, 'guestId' => $this->guests['Adaeze Obi']->getId()->toRfc4122(), 'item' => 'chicken', 'mark' => 'bringAfter', 'instead' => ['key' => 'beef', 'name' => 'Beef']]],
            Vec\map(Type\vec(Type\mixed_dict())->coerce($this->last()['changed']), static fn (array $one): array => Dict\select_keys($one, ['plateId', 'guestId', 'item', 'mark', 'instead'])),
        );
        $onTray = self::trayOf($this->read(), Type\string()->coerce($tray['id']));
        self::assertContains([$plate, 'beef'], Vec\map(self::marksOf($onTray), static fn (array $one): array => [$one['plateId'], $one['item']]), 'the replacement stays at its stop');
    }

    #[Test]
    public function aKeptNotOnOnAnItemServedWithoutSaysNothingWasServedInstead(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $plate = Type\string()->coerce($this->orderOf('Adaeze Obi')['id']);
        $this->itemState('chicken', 'runOut');
        $this->replace('chicken', null, 'Adaeze Obi');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->put('/trays/' . Type\string()->coerce($tray['id']) . '/marks', ['plateId' => $plate, 'item' => 'chicken', 'mark' => 'notOn']);
        $this->assertRefused(409, ErrorCode::ServiceChanged->type());
        self::assertSame([['item' => 'chicken', 'mark' => 'notOn', 'instead' => null]], Vec\map(Type\vec(Type\mixed_dict())->coerce($this->last()['changed']), static fn (array $one): array => Dict\select_keys($one, ['item', 'mark', 'instead'])));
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

    #[Test]
    public function aPreparingItemRunOutKeepsItsHeldGuestsHeldNowWaitingForAChoice(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'preparing', 10);
        self::assertSame([true, ['chicken'], []], [$this->orderOf('Adaeze Obi')['held'], $this->orderOf('Adaeze Obi')['holding'], $this->orderOf('Adaeze Obi')['waitingForChoice']]);

        $this->itemState('chicken', 'runOut');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $order = $this->orderOf('Adaeze Obi');
        self::assertSame([true, ['chicken'], ['chicken']], [$order['held'], $order['holding'], $order['waitingForChoice']]);
        self::assertSame(['runOut', null, null], [$this->item('chicken')['state'], $this->item('chicken')['readyIn'], $this->item('chicken')['preparingSince']]);
    }

    #[Test]
    public function aReplacementThatIsPreparingHoldsTheGuestAgain(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('beef', 'preparing', 10);
        $this->itemState('chicken', 'runOut');

        $this->replace('chicken', 'beef', 'Adaeze Obi');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $order = $this->orderOf('Adaeze Obi');
        self::assertSame([true, ['beef'], []], [$order['held'], $order['holding'], $order['waitingForChoice']]);

        $this->itemState('beef', 'ready');
        self::assertFalse($this->orderOf('Adaeze Obi')['held']);
    }

    #[Test]
    public function serveWithoutLeavesListedAPlateItWouldEmptyAndRefusesItForOneGuest(): void
    {
        $course = self::em()->find(MenuCourse::class, $this->course->getId()) ?? self::fail('no course');
        $course->listOwnItems([]);
        self::em()->flush();
        ($this->answerOf(self::em()->find(Guest::class, $this->guests['Bola Ade']->getId()) ?? self::fail('no Bola'), $this->chicken) ?? self::fail('no answer'))->answer(MealAnswerKind::Chosen, $this->beef, null, [], []);
        self::em()->flush();
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        self::assertSame(['chicken'], self::itemKeys($this->orderOf('Adaeze Obi')));

        self::assertSame(['covers' => 0], $this->panel('chicken')['without'], 'Serve without covers no plate it would empty');
        $this->replace('chicken', null);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(0, $this->last()['changed']);
        self::assertSame(['chicken'], $this->orderOf('Adaeze Obi')['waitingForChoice'], 'she stays listed for her own choice');
        self::assertSame([['Adaeze Obi', true]], Vec\map(Type\vec(Type\mixed_dict())->coerce($this->panel('chicken')['waiting']), static fn (array $one): array => [$one['name'], $one['emptied']]));

        $this->replace('chicken', null, 'Adaeze Obi');
        $this->assertRefused(409, ErrorCode::PlateEmpty->type());
        self::assertSame(['chicken'], self::itemKeys($this->orderOf('Adaeze Obi')), 'nothing changed');
    }

    #[Test]
    public function aStandingChoiceReachesAPlateSentBackAndAnItemLeftToFollow(): void
    {
        $this->flag('Bola Ade', ['peanuts']);
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $tray = $this->startTray();
        $trayId = Type\string()->coerce($tray['id']);
        $adaeze = Type\string()->coerce($this->orderOf('Adaeze Obi')['id']);
        $this->takeOff($trayId, Type\string()->coerce($this->orderOf('Bola Ade')['id']));
        $this->markAll(self::trayOf($this->read(), $trayId), 'on');
        $this->toTheTable(self::trayOf($this->read(), $trayId));
        $this->post('/trays/' . $trayId . '/all-served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->itemState('chicken', 'runOut');
        self::assertSame([], $this->orderOf('Adaeze Obi')['waitingForChoice'], 'served with it On, she has it');
        $this->replace('chicken', 'beef');
        self::assertSame('beef', Type\mixed_dict()->coerce($this->item('chicken')['standing'])['with']);

        $this->post('/plates/' . $adaeze . '/sent-back', ['reason' => 'dropped']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([], $this->orderOf('Adaeze Obi')['waitingForChoice'], 'the plate sent back gets the standing choice at once');
        $hers = [...self::itemKeys($this->orderOf('Adaeze Obi')), ...Vec\flat_map($this->owed('Adaeze Obi'), self::itemKeys(...))];
        self::assertContains('beef', $hers);
        self::assertNotContains('chicken', $hers);

        $this->put('/plates/' . Type\string()->coerce($this->orderOf('Bola Ade')['id']) . '/choice', ['choice' => 'whatsReadyNow']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $bola = Type\string()->coerce($this->orderOf('Bola Ade')['id']);
        $second = $this->startTray();
        $this->toTheTable($second);
        $this->post('/trays/' . Type\string()->coerce($second['id']) . '/plates/' . $bola . '/served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([['toFollow', ['chicken']]], Vec\map($this->owed('Bola Ade'), static fn (array $one): array => [$one['owedReason'], self::itemKeys($one)]), 'a flagged guest is never covered');

        $this->flag('Bola Ade', []);
        $this->arrive('Chidi Eze');
        self::assertSame([['toFollow', ['beef']]], Vec\map($this->owed('Bola Ade'), static fn (array $one): array => [$one['owedReason'], self::itemKeys($one)]), 'the next write gives her To follow item the standing choice');
        self::assertSame([], $this->orderOf('Bola Ade')['waitingForChoice']);
    }

    #[Test]
    public function aReplacementOnAnUncheckedPlateAddsItsStationAsAStop(): void
    {
        $grill = new StaffStation($this->event, StationKind::Place, 'Grill', NameNormaliser::key('Grill'), null, 0);
        $grill->setWalkPosition(1);
        self::em()->persist($grill);
        self::em()->persist(new StaffItemStation($this->course, 'beef', $grill));
        self::em()->flush();
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $trayId = Type\string()->coerce($tray['id']);
        self::assertSame(['Pass'], Vec\map(Type\vec(Type\mixed_dict())->coerce($tray['stops']), static fn (array $stop): mixed => $stop['name']));
        $this->itemState('chicken', 'runOut');

        $this->replace('chicken', 'beef', 'Adaeze Obi');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $stops = Type\vec(Type\mixed_dict())->coerce(self::trayOf($this->read(), $trayId)['stops']);
        self::assertSame(['Pass', 'Grill'], Vec\map($stops, static fn (array $stop): mixed => $stop['name']));
        self::assertSame([['beef', null]], Vec\map(Type\vec(Type\mixed_dict())->coerce($stops[1]['marks']), static fn (array $mark): array => [$mark['item'], $mark['mark'] ?? null]), 'unmarked at its stop');
    }

    #[Test]
    public function aStationAccountMarksRunOutAndAvailableAgainAndIsGivenNoNames(): void
    {
        $tunde = $this->worker('tunde@ire.events', 'Tunde Disher', 'can_work_pass');
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->caller = $tunde;

        $this->itemState('chicken', 'runOut');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->replace('chicken', 'beef');
        self::assertSame(403, $this->statusCode(), 'choosing needs service.manage');
        $this->caller = $this->owner;
        $this->replace('chicken', 'beef', 'Bola Ade');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->caller = $tunde;

        $read = $this->read();
        $body = Json\encode($read);
        foreach (self::GUESTS as $name) {
            self::assertStringNotContainsString($name, $body, 'a station’s read names nobody');
        }
        self::assertStringNotContainsString('Ifeoma Nduka', $body);
        $adaeze = $this->guests['Adaeze Obi']->getId()->toRfc4122();
        $guest = Iter\search(Type\vec(Type\mixed_dict())->coerce(self::tableOf($read)['guests']), static fn (array $one): bool => $adaeze === $one['id']) ?? self::fail('no Adaeze');
        self::assertSame(['chicken'], Type\mixed_dict()->coerce($guest['order'])['waitingForChoice'], 'with seats and who waits');

        $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'chicken', 'expected' => null]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($tunde->getId()->toRfc4122(), Type\vec(Type\mixed_dict())->coerce($this->itemAs($this->owner, 'chicken')['runOuts'])[0]['availableBy']);
        self::assertSame(['chicken', 'jollof rice', 'plantain'], self::itemKeys($this->orderOfAs($this->owner, 'Adaeze Obi')));
        self::assertSame(['beef', 'jollof rice', 'plantain'], self::itemKeys($this->orderOfAs($this->owner, 'Bola Ade')));
    }

    #[Test]
    public function anotherOrganisationsEventIsNotFound(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->caller = $this->account('other@elsewhere.events', 'Tunde Other');

        $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'chicken', 'expected' => null]);
        self::assertSame(404, $this->statusCode(), 'available ' . Json\encode($this->last()));
        $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/course/' . $this->courseId() . '/items/choices?item=chicken');
        self::assertSame(404, $this->statusCode(), 'choices ' . Json\encode($this->last()));
        $this->replace('chicken', 'beef');
        self::assertSame(404, $this->statusCode(), 'replacements ' . Json\encode($this->last()));
        self::assertSame('runOut', $this->itemAs($this->owner, 'chicken')['state']);
    }

    #[Test]
    public function aClientThatAppliesEachPatchHasWhatARefetchReturns(): void
    {
        $this->flag('Adaeze Obi', ['peanuts']);
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Chidi Eze');
        $this->fire();
        $steps = [
            'a run out' => fn () => $this->itemState('chicken', 'runOut'),
            'a choice for one guest' => fn () => $this->replace('chicken', 'grilled fish', 'Adaeze Obi'),
            'a bulk choice' => fn () => $this->replace('chicken', 'beef'),
            'a choice made again' => fn () => $this->replace('chicken', null, 'Bola Ade'),
            'Mark available again' => fn () => $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'chicken', 'expected' => null]),
        ];

        foreach ($steps as $what => $step) {
            $before = $this->read();
            $hub = self::service(RecordingHub::class);
            $hub->published = [];

            $step();

            self::assertLessThan(300, $this->statusCode(), $what . ': ' . Json\encode($this->last()));
            $patched = $before;
            $patches = Vec\filter($hub->published, static fn (Update $update): bool => isset(Type\mixed_dict()->coerce(Json\decode($update->getData()))['patch']));
            self::assertNotSame([], $patches, $what . ' published nothing');

            foreach ($patches as $update) {
                $data = Type\mixed_dict()->coerce(Json\decode($update->getData()));
                $patched = AppliedPatch::to($patched, Type\vec(Type\shape(['op' => Type\string(), 'path' => Type\string(), 'value' => Type\optional(Type\mixed())]))->coerce($data['patch']));
            }

            self::em()->clear();
            $now = $this->read();
            unset($now['phase'], $patched['phase']);
            self::assertSame($now, $patched, $what);
        }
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

    private function queueKitchen(): int
    {
        $queue = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/queues');
        $places = Vec\flat_map(Type\vec(Type\mixed_dict())->coerce($queue['sections']), static fn (array $section): array => Type\vec(Type\mixed_dict())->coerce($section['places']));
        $place = Iter\search($places, fn (array $one): bool => $this->tableKey() === $one['key']) ?? self::fail('no queue row');

        return Type\int()->coerce(Type\mixed_dict()->coerce($place['course'])['kitchen']);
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

    /** @return list<mixed> */
    private function changed(string $item): array
    {
        return Vec\map(Type\vec(Type\mixed_dict())->coerce($this->panel($item)['changed']), static fn (array $one): mixed => $one['name']);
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

    /** @return ?array<array-key, mixed> */
    private function alertOn(string $item): ?array
    {
        return Iter\search(Type\vec(Type\mixed_dict())->coerce($this->summary()['alerts']), static fn (array $one): bool => 'runOut' === $one['kind'] && $item === Type\mixed_dict()->coerce($one['item'])['key']);
    }

    /** @param list<string> $allergens */
    private function flag(string $name, array $allergens): void
    {
        $by = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $guest = self::em()->find(Guest::class, $this->guests[$name]->getId()) ?? self::fail('no guest ' . $name);
        self::service(GuestNeedsRecord::class)->write($guest, new GuestNeeds([NeedKind::Allergen->value => $allergens], [], null), $by);
        self::em()->flush();
    }

    /** @return array<array-key, mixed> */
    private function orderOfAs(User $user, string $name): array
    {
        $caller = $this->caller;
        $this->caller = $user;
        $order = $this->orderOf($name);
        $this->caller = $caller;

        return $order;
    }

    private function worker(string $address, string $name, string $role): User
    {
        $user = $this->account($address, $name);

        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $user]) as $email) {
            $email->setVerifiedAt(new DateTimeImmutable('2027-03-01T00:00:00Z'));
        }

        self::em()->flush();
        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/people', ['address' => $address, 'role' => $role]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return self::em()->find(User::class, $user->getId()) ?? self::fail('no ' . $name);
    }

    private function waiter(string $address, string $name): User
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $section = self::em()->find(SeatingSection::class, $this->section->getId()) ?? self::fail('no section');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $station = self::em()->getRepository(StaffStation::class)->findOneBy(['section' => $section]) ?? new StaffStation($event, StationKind::Section, $section->getName(), NameNormaliser::key($section->getName()), $section, 0);
        self::em()->persist($station);
        self::service(StaffRoster::class)->add($event, new StaffDetails($name, null, $address), null, null, $owner, allowShared: true)->setStation($station);
        self::em()->flush();

        return $this->worker($address, $name, 'can_work_floor');
    }
}
