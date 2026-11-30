<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Service\OrderMaker;
use App\Entity\Guest;
use App\Entity\MealAnswer;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\MenuDishChoice;
use App\Entity\MenuDishVariant;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\MealAnswerKind;
use App\Enum\NeedKind;
use App\Tests\Traits\StoresMealAnswers;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** sc-105404: Change a plate gives one guest a new dish for one course while it can still change, never one their flags rule out. */
final class ChangePlateTest extends ServiceTestCase
{
    use StoresMealAnswers;

    private MenuDish $fish;

    private MenuDish $groundnut;

    private MenuDish $coconut;

    private MenuDishVariant $beef;

    private MenuDishVariant $chicken;

    private MenuDish $curry;

    private MenuDish $stew;

    protected function setUp(): void
    {
        parent::setUp();
        $this->fish = new MenuDish($this->course, null, 'Grilled fish', null, ['fish'], [], 0);
        $this->groundnut = new MenuDish($this->course, null, 'Groundnut soup', null, ['peanuts'], [], 1);
        $this->coconut = new MenuDish($this->course, null, 'Coconut rice', null, [], [], 2);
        $this->beef = new MenuDishVariant($this->coconut, 'Beef', false, [], ['halal'], null, 0);
        $this->chicken = new MenuDishVariant($this->coconut, 'Chicken', false, ['celery'], [], null, 1);
        $side = new MenuDishChoice($this->coconut, 'And a side?', 1, true, 0);
        $this->coconut->listItems([['kind' => 'fixed', 'name' => 'Coconut rice'], ['kind' => 'variants'], ['kind' => 'choice', 'choiceId' => $side->getId()->toRfc4122()]]);
        $this->curry = new MenuDish($this->course, null, 'Goat curry', null, null, [], 3);
        $this->stew = new MenuDish($this->course, null, 'Vegetable stew', null, [], ['vegan', 'vegetarian'], 4);
        Iter\apply([$this->fish, $this->groundnut, $this->coconut, $this->beef, $this->chicken, $side, $this->curry, $this->stew], static fn (object $row) => self::em()->persist($row));
        self::em()->flush();
        $this->picks($this->fish->getId()->toRfc4122(), $this->guests['Adaeze Obi']);
        $this->picks($this->fish->getId()->toRfc4122(), $this->guests['Bola Ade']);
    }

    #[Test]
    public function aFiredCourseAtToServeTakesTheNewDishAtOnceKeepingItsPlaceAndAChoiceInItIsChefsChoice(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $before = $this->orderOf('Adaeze Obi');
        $bola = $this->orderOf('Bola Ade');

        $id = $this->addPlate('1', $this->coconut, $this->beef);
        $this->done($id);

        $after = $this->orderOf('Adaeze Obi');
        self::assertSame($before['id'], $after['id'], 'the same order, so it keeps its seat on the next tray');
        self::assertSame(['coconut rice', 'beef', OrderMaker::CHEFS_CHOICE, 'jollof rice', 'plantain'], self::itemKeys($after));
        self::assertSame(['toServe', $before['steps']], [$after['stage'], $after['steps']]);
        self::assertSame([['at' => '2027-03-06T19:00:00.000+00:00', 'by' => $this->owner->getId()->toRfc4122()]], $after['changes']);
        self::assertSame($bola, $this->orderOf('Bola Ade'), 'no other order changes');
        self::assertSame('done', Type\mixed_dict()->coerce($this->request($id)['closed'])['outcome']);
        self::assertSame($this->fish->getId()->toRfc4122(), $this->pickedDish('Adaeze Obi'), 'the pick before the event is unchanged');
    }

    #[Test]
    public function aCourseNotYetFiredIsKeptAndItsOrderIsMadeWithTheNewDishWhenItIs(): void
    {
        $this->arrive('Adaeze Obi');
        $plates = $this->plates();
        self::assertSame(['Main', false, true, ['name' => 'Grilled fish', 'variant' => null]], self::seatCourse($plates, '1', $this->course, ['name', 'fired', 'changeable', 'now']));

        $this->done($this->addPlate('1', $this->stew));
        $this->fire();

        $order = $this->orderOf('Adaeze Obi');
        self::assertSame(['vegetable stew', 'jollof rice', 'plantain'], self::itemKeys($order));
        self::assertCount(1, Type\vec(Type\mixed())->coerce($order['changes']), 'the order records the change');
    }

    #[Test]
    public function aGuestNotHereYetGetsTheNewDishWhenTheyArrive(): void
    {
        $this->arrive('Bola Ade');
        $this->fire();

        $this->done($this->addPlate('1', $this->stew));
        self::assertNull($this->guestOf(self::tableOf($this->read()), 'Adaeze Obi')['order']);

        $this->arrive('Adaeze Obi');
        self::assertSame(['vegetable stew', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Adaeze Obi')));
    }

    #[Test]
    public function aGuestWhoChoseNothingForAFiredCourseGetsAnOrderAtToServeAtOnce(): void
    {
        $this->course->setSkippable(true);
        self::em()->persist(new MealAnswer($this->guests['Chidi Eze'], $this->course, MealAnswerKind::Skipped, null, null, [], []));
        self::em()->flush();
        $this->arrive('Chidi Eze');
        $this->fire();
        self::assertNull(self::seatCourse($this->plates(), '3', $this->course, ['now'])[0]);

        $this->done($this->addPlate('3', $this->stew));

        $order = $this->orderOf('Chidi Eze');
        self::assertSame(['toServe', ['vegetable stew', 'jollof rice', 'plantain']], [$order['stage'], self::itemKeys($order)]);
    }

    #[Test]
    public function aPlateSentBackCanChange(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $this->toTheTable($tray);
        $this->post('/trays/' . Type\string()->coerce($tray['id']) . '/all-served');
        $plate = Type\string()->coerce($this->orderOf('Adaeze Obi')['id']);
        $this->post('/plates/' . $plate . '/sent-back', ['reason' => 'wrongDish']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->done($this->addPlate('1', $this->stew));

        $order = $this->orderOf('Adaeze Obi');
        self::assertSame([$plate, 'toServe', 'sentBack', ['vegetable stew', 'jollof rice', 'plantain']], [$order['id'], $order['stage'], $order['owedReason'], self::itemKeys($order)]);

        $this->post('/undo', ['subject' => $plate]);
        $this->assertRefused(409, ErrorCode::Conflict->type());
        self::assertSame($order, $this->orderOf('Adaeze Obi'), 'the send-back before the change is not undone over the new dish');
    }

    #[Test]
    public function aHeldChoiceBeforeTheChangeIsNotUndoneOntoTheNewItems(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('grilled fish', 'preparing');
        $order = Type\string()->coerce($this->orderOf('Adaeze Obi')['id']);
        $this->put('/plates/' . $order . '/choice', ['choice' => 'waitForAll']);
        $this->done($this->addPlate('1', $this->stew));
        $changed = $this->orderOf('Adaeze Obi');

        $this->post('/undo', ['subject' => $order]);
        $this->assertRefused(409, ErrorCode::Conflict->type());
        self::assertSame($changed, $this->orderOf('Adaeze Obi'));
    }

    #[Test]
    public function aDishWithVariantsIsOfferedOncePerVariantAndWhatTheGuestHasNowIsNot(): void
    {
        $dishes = $this->dishesFor('1');

        self::assertSame(
            [['Groundnut soup', null], ['Coconut rice', 'Beef'], ['Coconut rice', 'Chicken'], ['Goat curry', null], ['Vegetable stew', null]],
            Vec\map($dishes, static fn (array $one): array => [$one['name'], $one['variantName']]),
        );
        self::assertSame(['And a side?'], $dishes[1]['choices']);
        self::assertSame(['halal'], $dishes[1]['suitable']);
    }

    #[Test]
    public function heldIsWorkedOutAgainFromTheNewItemsAndAHeldChoiceIsCleared(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('grilled fish', 'preparing');
        $order = Type\string()->coerce($this->orderOf('Adaeze Obi')['id']);
        $this->put('/plates/' . $order . '/choice', ['choice' => 'waitForAll']);
        self::assertSame([true, 'waitForAll'], [$this->orderOf('Adaeze Obi')['held'], $this->orderOf('Adaeze Obi')['choice']]);

        $this->done($this->addPlate('1', $this->stew));

        self::assertSame([false, null], [$this->orderOf('Adaeze Obi')['held'], $this->orderOf('Adaeze Obi')['choice']]);
    }

    #[Test]
    public function anAllergenRulesADishOutAndSoDoesOneWhoseAllergensAreNotStated(): void
    {
        $this->needs('Adaeze Obi', ['peanuts']);
        $refused = Vec\map($this->dishesFor('1'), static fn (array $one): mixed => $one['refused']);

        self::assertSame([['why' => 'allergen', 'flag' => 'peanuts'], null, null, ['why' => 'notStated'], null], $refused);

        foreach ([$this->groundnut, $this->curry] as $dish) {
            $this->post('/requests', ['table' => $this->tableKey(), 'seat' => '1', 'kind' => 'plate', 'dish' => $dish->getId()->toRfc4122(), 'variant' => null, 'words' => 'Something else']);
            self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
            self::assertSame(['dish'], $this->wrongFields());
        }

        self::assertSame([], $this->openRequests());
    }

    #[Test]
    public function aDietRefusesNothingAndAnOtherAllergyIsNotCheckedNorSetsOffTheNotStatedRule(): void
    {
        $by = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(GuestNeedsRecord::class)->write(
            $this->guest('Adaeze Obi'),
            new GuestNeeds([NeedKind::Allergen->value => [NeedKind::OTHER], NeedKind::Diet->value => ['vegan']], [NeedKind::Allergen->value => 'kiwi'], null),
            $by,
        );
        self::em()->flush();

        $seat = self::seatOf($this->plates(), '1');
        self::assertSame([null, null, null, null, null], Vec\map($this->dishesFor('1'), static fn (array $one): mixed => $one['refused']));
        self::assertSame(['kiwi', ['vegan']], [Type\mixed_dict()->coerce($seat['flags'])['allergenOther'], Type\mixed_dict()->coerce($seat['flags'])['diet']]);
    }

    #[Test]
    public function aCourseIsNotOfferedOnceDishingAndASeatWithNothingThatCanChangeCannotBeChosen(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->startTray();

        self::assertSame([false, 'dishing', []], self::seatCourse($this->plates(), '1', $this->course, ['changeable', 'stage', 'dishes']));

        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => '1', 'kind' => 'plate', 'dish' => $this->stew->getId()->toRfc4122(), 'words' => 'Stew instead']);
        self::assertSame(422, $this->statusCode());
        self::assertSame(['seat'], $this->wrongFields());
    }

    #[Test]
    public function aSeatAndANewDishAreRequiredAndEachMissingFieldIsNamedInTheFormsOrder(): void
    {
        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => 'plate', 'words' => '']);
        self::assertSame(422, $this->statusCode());
        self::assertSame(['seat', 'dish', 'words'], $this->wrongFields());

        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => '1', 'kind' => 'plate', 'dish' => null, 'words' => 'Stew instead']);
        self::assertSame(['dish'], $this->wrongFields());

        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => '1', 'kind' => 'plate', 'dish' => $this->fish->getId()->toRfc4122(), 'words' => 'The same again']);
        self::assertSame(['dish'], $this->wrongFields(), 'what the guest has now is not offered');
        self::assertSame([], $this->openRequests());
    }

    #[Test]
    public function doneIsRefusedWithPlateStageInvalidOnceTheOrderIsDishingAndNothingChanges(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $id = $this->addPlate('1', $this->stew);
        $this->startTray();

        $this->post('/requests/' . $id . '/done');

        $this->assertRefused(409, ErrorCode::PlateStageInvalid->type());
        $request = $this->request($id);
        self::assertSame([null, false, true, 'stage'], [$request['closed'], $request['canDone'], $request['canDecline'], Type\mixed_dict()->coerce($request['plate'])['blocked']]);
        self::assertSame(['grilled fish', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Adaeze Obi')));
    }

    #[Test]
    public function doneIsRefusedWithDishNotForGuestWhenAFlagAddedSinceRulesTheDishOutAndTheBodyNamesNoFlag(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $id = $this->addPlate('1', $this->groundnut);
        $this->needs('Adaeze Obi', ['peanuts']);

        $this->post('/requests/' . $id . '/done');

        $this->assertRefused(409, ErrorCode::DishNotForGuest->type());
        self::assertFalse(Str\contains(Str\lowercase(Json\encode($this->last())), 'peanut'));
        $request = $this->request($id);
        self::assertSame([null, false, 'flag'], [$request['closed'], $request['canDone'], Type\mixed_dict()->coerce($request['plate'])['blocked']]);
        self::assertSame(['grilled fish', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Adaeze Obi')));
    }

    #[Test]
    public function theCardReadsTheCourseWhatTheGuestHasNowTheNewDishAndTheirFlags(): void
    {
        $this->needs('Adaeze Obi', ['sesame']);
        $id = $this->addPlate('1', $this->coconut, $this->beef);

        $plate = Type\mixed_dict()->coerce($this->request($id)['plate']);
        self::assertSame(['id' => $this->courseId(), 'name' => 'Main'], $plate['course']);
        self::assertSame(['name' => 'Grilled fish', 'variant' => null], $plate['now']);
        self::assertSame(['name' => 'Coconut rice', 'variant' => 'Beef'], $plate['next']);
        self::assertSame(['sesame'], Type\mixed_dict()->coerce($plate['flags'])['allergens']);
        self::assertNull($plate['blocked']);
    }

    #[Test]
    public function theOtherKindsAreAddedWithoutASeatsPlateAsBefore(): void
    {
        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => 'table', 'words' => 'More water']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertNull($this->openRequests()[0]['plate']);
    }

    private function addPlate(string $seat, MenuDish $dish, ?MenuDishVariant $variant = null): string
    {
        $body = $this->post('/requests', ['table' => $this->tableKey(), 'seat' => $seat, 'kind' => 'plate', 'dish' => $dish->getId()->toRfc4122(), 'variant' => $variant?->getId()->toRfc4122(), 'words' => 'Would like something else']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\string()->coerce($body['id']);
    }

    private function done(string $id): void
    {
        $this->post('/requests/' . $id . '/done');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @param list<string> $allergens */
    private function needs(string $name, array $allergens): void
    {
        $by = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(GuestNeedsRecord::class)->write($this->guest($name), new GuestNeeds([NeedKind::Allergen->value => $allergens], [], null), $by);
        self::em()->flush();
    }

    private function guest(string $name): Guest
    {
        return self::em()->find(Guest::class, $this->guests[$name]->getId()) ?? self::fail('no guest');
    }

    /** @return list<array<array-key, mixed>> */
    private function plates(): array
    {
        $body = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/requests/plates?table=' . $this->tableKey());
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Type\vec(Type\mixed_dict())->coerce($body['seats']);
    }

    /**
     * @param list<array<array-key, mixed>> $plates
     *
     * @return array<array-key, mixed>
     */
    private static function seatOf(array $plates, string $seat): array
    {
        return Iter\search($plates, static fn (array $one): bool => $one['seat'] === $seat) ?? self::fail('no seat ' . $seat);
    }

    /**
     * @param list<array<array-key, mixed>> $plates
     * @param list<string>                  $keys
     *
     * @return list<mixed>
     */
    private static function seatCourse(array $plates, string $seat, MenuCourse $course, array $keys): array
    {
        $courses = Type\vec(Type\mixed_dict())->coerce(self::seatOf($plates, $seat)['courses']);
        $one = Iter\search($courses, static fn (array $entry): bool => $entry['id'] === $course->getId()->toRfc4122()) ?? self::fail('no course');

        return Vec\map($keys, static fn (string $key): mixed => $one[$key]);
    }

    /** @return list<array<array-key, mixed>> */
    private function dishesFor(string $seat): array
    {
        return Type\vec(Type\mixed_dict())->coerce(self::seatCourse($this->plates(), $seat, $this->course, ['dishes'])[0]);
    }

    /** @return list<array<array-key, mixed>> */
    private function openRequests(): array
    {
        $body = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/floor');

        return Vec\filter(Type\vec(Type\mixed_dict())->coerce($body['requests']), static fn (array $one): bool => null === $one['closed']);
    }

    /** @return array<array-key, mixed> */
    private function request(string $id): array
    {
        $body = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/floor');

        return Iter\search(Type\vec(Type\mixed_dict())->coerce($body['requests']), static fn (array $one): bool => $one['id'] === $id) ?? self::fail('no request');
    }

    /** @return list<string> */
    private function wrongFields(): array
    {
        return Vec\map(Type\vec(Type\shape(['propertyPath' => Type\string()], true))->coerce($this->last()['violations'] ?? []), static fn (array $one): string => $one['propertyPath']);
    }

    private function pickedDish(string $name): ?string
    {
        $dish = $this->db()->fetchOne('SELECT dish_id FROM meal_answers WHERE guest_id = ?', [$this->guests[$name]->getId()->toRfc4122()]);

        return false === $dish ? null : Type\nullable(Type\string())->coerce($dish);
    }
}
