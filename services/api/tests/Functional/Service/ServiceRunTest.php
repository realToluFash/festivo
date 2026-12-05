<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Entity\Event;
use App\Entity\MenuChoiceOption;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\MenuDishChoice;
use App\Entity\MenuDishVariant;
use App\Entity\ScheduleItem;
use App\Entity\SeatingTable;
use App\Entity\ServicePlate;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventStatus;
use App\Enum\OwedReason;
use App\Enum\PlateStage;
use App\Repository\EmailAddressRepository;
use App\Tests\Double\Messaging\RecordingHub;
use DateTimeImmutable;
use Doctrine\Persistence\ManagerRegistry;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\File;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Mercure\Update;
use Symfony\Component\Uid\Uuid;

final class ServiceRunTest extends ServiceTestCase
{
    private MenuCourse $starter;

    private MenuCourse $dessert;

    private SeatingTable $empty;

    private SeatingTable $second;

    protected function setUp(): void
    {
        parent::setUp();
        $this->starter = new MenuCourse($this->event, 'Starter', null, -1);
        $this->starter->listOwnItems(['Puff puff']);
        $this->dessert = new MenuCourse($this->event, 'Dessert', null, 1);
        $this->dessert->listOwnItems(['Chin chin']);
        self::em()->persist($this->starter);
        self::em()->persist($this->dessert);
        $this->empty = $this->tableIn($this->section, 'Table 2');
        $this->second = $this->tableIn($this->section, 'Table 3');
        $this->seat('Femi Ojo', $this->second, 1);
        self::em()->flush();
    }

    #[Test]
    public function serviceStartsOnlyWhileTheEventIsHappeningNowOrPaused(): void
    {
        $this->post('/start');
        $this->assertRefused(409, ErrorCode::EventNotHappening->type());
        $this->managerResetAfterARefusal();

        $event = $this->liveEvent();
        $event->pause(new DateTimeImmutable('2027-03-06T18:50:00Z'));
        self::em()->flush();

        $room = $this->room($this->post('/start'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('on', $room['phase']);
        self::assertSame(['id' => $this->courseId($this->starter), 'name' => 'Starter', 'number' => 1, 'since' => '2027-03-06T19:00:00.000+00:00'], $room['course']);
        self::assertSame('on', $this->read()['phase']);
    }

    #[Test]
    public function startingTwiceChangesNothing(): void
    {
        $this->liveEvent();
        $this->post('/start');
        self::mockTime(new DateTimeImmutable('2027-03-06T19:05:00Z'));

        $room = $this->room($this->post('/start'));

        self::assertSame(200, $this->statusCode());
        self::assertSame('2027-03-06T19:00:00.000+00:00', $room['startedAt']);
    }

    #[Test]
    public function withoutAMenuServiceCannotStart(): void
    {
        $this->liveEvent();
        self::em()->getConnection()->executeStatement('DELETE FROM menu_courses');
        self::em()->clear();

        $this->post('/start');

        $this->assertRefused(409, ErrorCode::ServiceNoMenu->type());
    }

    #[Test]
    public function fireNextCourseAndEndAreRefusedBeforeServiceStarts(): void
    {
        $this->liveEvent();

        foreach ([['/fires', ['course' => $this->courseId()]], ['/next-course', null], ['/end', null]] as [$path, $body]) {
            $this->post($path, $body);
            $this->assertRefused(409, ErrorCode::ServiceNotStarted->type());
        }

        self::assertSame(0, $this->rowsIn('service_firings'));
    }

    #[Test]
    public function aFireMakesAnOrderForEveryArrivedGuestAndOneForAGuestWhoArrivesAfter(): void
    {
        $this->startService();
        $this->arrive('Adaeze Obi', 'Bola Ade');

        $body = $this->post('/fires', ['course' => $this->courseId($this->starter), 'tables' => [$this->tableKey()]]);

        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertSame([$this->tableKey()], self::fireResult($body)['fired']);
        self::assertSame(2, $this->ordersOf($this->starter));

        $this->arrive('Chidi Eze');

        self::assertSame(3, $this->ordersOf($this->starter));
    }

    #[Test]
    public function firingATableAgainChangesNothingAndIsNotRefused(): void
    {
        $this->startService();
        $this->arrive('Adaeze Obi');
        $this->post('/fires', ['course' => $this->courseId($this->starter), 'tables' => [$this->tableKey()]]);

        $body = $this->post('/fires', ['course' => $this->courseId($this->starter), 'tables' => [$this->tableKey()]]);

        self::assertSame(200, $this->statusCode());
        self::assertSame(['fired' => [], 'already' => [$this->tableKey()], 'refused' => [], 'movedTo' => null], self::fireResult($body));
        self::assertSame(1, $this->rowsIn('service_firings'));
    }

    #[Test]
    public function aTableWithNoOneSeatedIsRefusedWhileTheOthersFire(): void
    {
        $this->startService();

        $body = $this->post('/fires', ['course' => $this->courseId($this->starter)]);

        $result = self::fireResult($body);
        self::assertSame([$this->tableKey(), self::keyOf($this->second)], $result['fired']);
        self::assertSame([['table' => self::keyOf($this->empty), 'reason' => 'noOneSeated']], $result['refused']);
    }

    #[Test]
    public function aSectionFiresItsTablesAndChoosingNothingSendsNothing(): void
    {
        $this->startService();

        $body = $this->post('/fires', ['course' => $this->courseId($this->starter), 'section' => $this->section->getId()->toRfc4122()]);
        self::assertSame([$this->tableKey(), self::keyOf($this->second)], self::fireResult($body)['fired']);

        $this->post('/fires', ['course' => $this->courseId(), 'tables' => []]);
        self::assertSame(422, $this->statusCode());
        self::assertSame(2, $this->rowsIn('service_firings'));
    }

    #[Test]
    public function firingALaterCourseMovesTheRoomOnAndTheCurrentOrAnEarlierOneDoesNot(): void
    {
        $this->startService();
        self::mockTime(new DateTimeImmutable('2027-03-06T19:10:00Z'));

        $body = $this->post('/fires', ['course' => $this->courseId(), 'tables' => [$this->tableKey()]]);
        self::assertSame($this->courseId(), self::fireResult($body)['movedTo']);
        self::assertSame(['id' => $this->courseId(), 'name' => 'Main', 'number' => 2, 'since' => '2027-03-06T19:10:00.000+00:00'], $this->room($body)['course']);

        self::mockTime(new DateTimeImmutable('2027-03-06T19:20:00Z'));
        $body = $this->post('/fires', ['course' => $this->courseId(), 'tables' => [self::keyOf($this->second)]]);
        self::assertNull(self::fireResult($body)['movedTo']);

        $body = $this->post('/fires', ['course' => $this->courseId($this->starter), 'tables' => [self::keyOf($this->second)]]);
        self::assertNull(self::fireResult($body)['movedTo']);
        self::assertSame('2027-03-06T19:10:00.000+00:00', Type\shape(['since' => Type\string()], true)->coerce($this->room($body)['course'])['since']);
    }

    #[Test]
    public function aNewlyFiredCoursesTrayWaitsForTheEarlierCoursesToServeOrdersAtThatTable(): void
    {
        $this->startService();
        $this->arrive('Adaeze Obi');
        $this->post('/fires', ['course' => $this->courseId($this->starter), 'tables' => [$this->tableKey()]]);
        $this->post('/fires', ['course' => $this->courseId(), 'tables' => [$this->tableKey()]]);

        $this->post('/course/' . $this->courseId() . '/trays', ['table' => $this->tableKey()]);
        $this->assertRefused(409, ErrorCode::TableNothingToServe->type());
        self::assertSame(0, $this->rowsIn('service_trays'));

        self::assertSame([$this->orderPlate($this->starter, 'Adaeze Obi')->getId()->toRfc4122()], $this->startTray(course: $this->starter)['plates']);
        self::assertSame([$this->orderPlate($this->course, 'Adaeze Obi')->getId()->toRfc4122()], $this->startTray()['plates']);
    }

    #[Test]
    public function firingTheSameTableTwiceInOneAskFiresItOnce(): void
    {
        $this->startService();
        $this->arrive('Adaeze Obi');

        $body = $this->post('/fires', ['course' => $this->courseId($this->starter), 'tables' => [$this->tableKey(), $this->tableKey()]]);

        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertSame([$this->tableKey()], self::fireResult($body)['fired']);
        self::assertSame(1, $this->rowsIn('service_firings'));
        self::assertSame(1, $this->ordersOf($this->starter));
    }

    #[Test]
    public function nextCourseMovesOnWithoutFiringAndTheLastCourseHasNone(): void
    {
        $this->startService();

        $room = $this->room($this->post('/next-course'));
        self::assertSame('Main', Type\shape(['name' => Type\string()], true)->coerce($room['course'])['name']);
        self::assertSame(0, $this->rowsIn('service_firings'));

        $this->post('/next-course');
        $this->post('/next-course');
        $this->assertRefused(409, ErrorCode::ServiceLastCourse->type());
    }

    #[Test]
    public function afterEndServiceNothingFiresAndALateArrivalGetsNoOrder(): void
    {
        $this->startService();
        $this->arrive('Adaeze Obi');
        $this->post('/fires', ['course' => $this->courseId($this->starter), 'tables' => [$this->tableKey()]]);

        $room = $this->room($this->post('/end'));
        self::assertSame('ended', $room['phase']);
        self::assertSame('ended', $this->read()['phase']);

        $this->post('/fires', ['course' => $this->courseId(), 'tables' => [$this->tableKey()]]);
        $this->assertRefused(409, ErrorCode::ServiceEnded->type());
        $this->post('/next-course');
        $this->assertRefused(409, ErrorCode::ServiceEnded->type());
        $this->managerResetAfterARefusal();

        $this->arrive('Bola Ade');
        self::assertSame(1, $this->ordersOf($this->starter));
    }

    #[Test]
    public function serviceEndsWhenTheEventFinishesWithNobodyPressingEndService(): void
    {
        $this->startService();
        self::mockTime(new DateTimeImmutable('2027-03-07T01:30:00Z'));

        self::assertSame('ended', $this->room($this->as('GET', $this->path('')))['phase']);
        $this->post('/next-course');
        $this->assertRefused(409, ErrorCode::ServiceEnded->type());
    }

    #[Test]
    public function theSuggestionCountsTablesWithAGuestDueAndAnOwedPlateKeepsOneUnserved(): void
    {
        $this->startService();
        $this->arrive('Adaeze Obi', 'Femi Ojo');
        $this->post('/fires', ['course' => $this->courseId($this->starter)]);
        $this->serve($this->starter, 'Adaeze Obi');

        $room = $this->room($this->as('GET', $this->path('')));
        self::assertNull($room['suggestion'], 'one of two tables served is 50%');

        $this->put('/courses/' . $this->courseId() . '/suggest-at', ['percent' => 50]);
        $suggestion = Type\mixed_dict()->coerce($this->room($this->last())['suggestion']);
        self::assertSame(['served' => 1, 'of' => 2], ['served' => $suggestion['served'], 'of' => $suggestion['of']]);
        self::assertSame(['id' => $this->courseId(), 'name' => 'Main'], $suggestion['course']);

        $order = $this->orderPlate($this->starter, 'Adaeze Obi');
        self::em()->persist(ServicePlate::owed($order, [['key' => 'puff-puff', 'name' => 'Puff puff']], OwedReason::SentBack, new DateTimeImmutable('2027-03-06T19:00:00Z'), $this->owner));
        self::em()->flush();

        self::assertNull($this->room($this->as('GET', $this->path('')))['suggestion']);
    }

    #[Test]
    public function aTableWhoseGuestsAreNotHereYetIsLeftOut(): void
    {
        $this->startService();
        $this->arrive('Adaeze Obi');
        $this->post('/fires', ['course' => $this->courseId($this->starter)]);
        $this->serve($this->starter, 'Adaeze Obi');

        $suggestion = Type\mixed_dict()->coerce($this->room($this->as('GET', $this->path('')))['suggestion']);

        self::assertSame([1, 1], [$suggestion['served'], $suggestion['of']]);
    }

    #[Test]
    public function notYetHoldsTheSuggestionFiveMinutesThroughAReload(): void
    {
        $this->suggestingMain();

        $room = $this->room($this->post('/courses/' . $this->courseId() . '/not-yet'));
        self::assertSame('2027-03-06T19:05:00.000+00:00', Type\mixed_dict()->coerce($room['suggestion'])['heldUntil']);

        self::mockTime(new DateTimeImmutable('2027-03-06T19:04:59Z'));
        self::assertSame('2027-03-06T19:05:00.000+00:00', Type\mixed_dict()->coerce($this->room($this->as('GET', $this->path('')))['suggestion'])['heldUntil']);

        self::mockTime(new DateTimeImmutable('2027-03-06T19:05:00Z'));
        self::assertNull(Type\mixed_dict()->coerce($this->room($this->as('GET', $this->path('')))['suggestion'])['heldUntil']);
    }

    #[Test]
    public function thePromptShowsOnceItsItemStartsAndStandsInForTheSuggestion(): void
    {
        $this->suggestingMain();
        $this->linkedItemStarts($this->course);

        $room = $this->room($this->as('GET', $this->path('')));

        self::assertSame(['id' => $this->courseId(), 'name' => 'Main'], Type\mixed_dict()->coerce($room['prompt'])['course']);
        self::assertSame('Main course', Type\mixed_dict()->coerce(Type\mixed_dict()->coerce($room['prompt'])['item'])['title']);
        self::assertNull($room['suggestion']);
    }

    #[Test]
    public function startingTheLinkedItemSendsTheRoomWithItsPrompt(): void
    {
        $this->startService();
        $course = self::em()->find(MenuCourse::class, $this->course->getId()) ?? self::fail('no course');
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $item = new ScheduleItem($event, 'Main course', new DateTimeImmutable('2027-03-06T18:00:00Z'), self::em()->find(User::class, $this->owner->getId()));
        $item->linkCourse($course);
        self::em()->persist($item);
        self::em()->flush();
        self::service(RecordingHub::class)->published = [];

        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/schedule/items/' . $item->getId()->toRfc4122() . '/presses', ['kind' => 'start'], ['HTTP_IDEMPOTENCY_KEY' => 'start-main']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $rooms = Vec\filter($this->published(), static fn (array $one): bool => 'room' === ($one['type'] ?? null));
        self::assertNotSame([], $rooms);
        $room = Type\mixed_dict()->coerce(Vec\values($rooms)[Iter\count($rooms) - 1]['room'] ?? null);
        self::assertSame(['id' => $this->courseId(), 'name' => 'Main'], Type\mixed_dict()->coerce($room['prompt'])['course']);
    }

    #[Test]
    public function notNowDismissesThePromptForGoodAndHoldsItsSuggestion(): void
    {
        $this->suggestingMain();
        $this->linkedItemStarts($this->course);

        $room = $this->room($this->post('/courses/' . $this->courseId() . '/not-now'));

        self::assertNull($room['prompt']);
        self::assertSame('2027-03-06T19:05:00.000+00:00', Type\mixed_dict()->coerce($room['suggestion'])['heldUntil']);
        self::mockTime(new DateTimeImmutable('2027-03-06T20:00:00Z'));
        self::assertNull($this->room($this->as('GET', $this->path('')))['prompt']);
    }

    #[Test]
    public function firingTheCourseAnywhereAnswersThePrompt(): void
    {
        $this->startService();
        $this->linkedItemStarts($this->course);
        self::assertNotNull($this->room($this->as('GET', $this->path('')))['prompt']);

        $room = $this->room($this->post('/fires', ['course' => $this->courseId(), 'tables' => [self::keyOf($this->second)]]));

        self::assertNull($room['prompt']);
    }

    #[Test]
    public function aThresholdOutsideFiftyToAHundredInTensIsRefused(): void
    {
        $this->startService();

        foreach ([85, 110, 40] as $percent) {
            $this->put('/courses/' . $this->courseId() . '/suggest-at', ['percent' => $percent]);
            self::assertSame(422, $this->statusCode(), (string) $percent);
        }

        self::assertSame(80, $this->db()->fetchOne('SELECT suggest_at FROM menu_courses WHERE id = :id', ['id' => $this->courseId()]));
    }

    #[Test]
    public function aFiredCoursesThresholdNoLongerChanges(): void
    {
        $this->startService();
        $this->post('/fires', ['course' => $this->courseId($this->starter)]);

        $this->put('/courses/' . $this->courseId($this->starter) . '/suggest-at', ['percent' => 60]);

        $this->assertRefused(409, ErrorCode::CourseFired->type());
    }

    #[Test]
    public function aFiredCoursesItemsStationsAndTheWalkingOrderNoLongerChange(): void
    {
        $dish = new MenuDish($this->starter, null, 'Puff puff', null, [], [], 0);
        $dish->listItems([['kind' => 'fixed', 'name' => 'Puff puff'], ['kind' => 'fixed', 'name' => 'Pepper sauce']]);
        self::em()->persist($dish);
        self::em()->flush();
        $this->startService();
        $this->post('/fires', ['course' => $this->courseId($this->starter)]);
        $menu = '/api/events/' . $this->event->getId()->toRfc4122() . '/menu';
        $stations = '/api/events/' . $this->event->getId()->toRfc4122() . '/stations';

        $this->as('PUT', $menu . '/courses/' . $this->courseId($this->starter), ['name' => 'Starter', 'answer' => 'same', 'skippable' => false, 'ownItems' => ['Chin chin']]);
        $this->assertRefused(409, ErrorCode::CourseFired->type());
        $this->as('PUT', $menu . '/dishes/' . $dish->getId()->toRfc4122(), ['name' => 'Puff puff', 'containsNone' => true, 'items' => [['kind' => 'fixed', 'name' => 'Puff puff'], ['kind' => 'fixed', 'name' => 'Pepper sauce'], ['kind' => 'fixed', 'name' => 'Zobo']]]);
        $this->assertRefused(409, ErrorCode::CourseFired->type());
        $this->as('PUT', $stations . '/courses/' . $this->courseId($this->starter) . '/dished-at', ['item' => 'Puff puff', 'place' => $this->courseId()]);
        $this->assertRefused(409, ErrorCode::CourseFired->type());
        $this->as('PUT', $stations . '/walking-order', ['order' => []]);
        $this->assertRefused(409, ErrorCode::CourseFired->type());
        $this->as('DELETE', $menu . '/courses/' . $this->courseId($this->starter));
        $this->assertRefused(409, ErrorCode::CourseFired->type());

        $this->as('PUT', $menu . '/dishes/' . $dish->getId()->toRfc4122(), ['name' => 'Puff puff, sugared', 'containsNone' => true, 'items' => [['kind' => 'fixed', 'name' => 'Puff puff'], ['kind' => 'fixed', 'name' => 'Pepper sauce']]]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as('PUT', $menu . '/courses/' . $this->courseId($this->dessert), ['name' => 'Dessert', 'answer' => 'choose', 'skippable' => false, 'ownItems' => ['Chin chin', 'Zobo']]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $courses = Type\shape(['menu' => Type\shape(['courses' => Type\vec(Type\shape(['id' => Type\string(), 'firedAt' => Type\nullable(Type\string()), 'ownItems' => Type\vec(Type\string())], true))], true)], true)->coerce($this->last())['menu']['courses'];
        $starter = Iter\search($courses, fn (array $course): bool => $course['id'] === $this->courseId($this->starter)) ?? self::fail('no starter');
        $dessert = Iter\search($courses, fn (array $course): bool => $course['id'] === $this->courseId($this->dessert)) ?? self::fail('no dessert');
        self::assertSame(['2027-03-06T19:00:00.000+00:00', ['Puff puff']], [$starter['firedAt'], $starter['ownItems']]);
        self::assertSame([null, ['Chin chin', 'Zobo']], [$dessert['firedAt'], $dessert['ownItems']]);

        $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/staff');
        $planned = Type\shape(['stations' => Type\shape(['courses' => Type\vec(Type\shape(['id' => Type\string(), 'firedAt' => Type\nullable(Type\string())], true))], true)], true)->coerce($this->last())['stations']['courses'];
        self::assertSame(
            [$this->courseId($this->starter) => '2027-03-06T19:00:00.000+00:00', $this->courseId($this->dessert) => null],
            Dict\filter_keys(Dict\pull($planned, static fn (array $course): ?string => $course['firedAt'], static fn (array $course): string => $course['id']), fn (string $id): bool => Iter\contains([$this->courseId($this->starter), $this->courseId($this->dessert)], $id)),
        );
    }

    #[Test]
    public function nothingChangesAFiredCoursesItemsWhileWhatIsNotAnItemStillChanges(): void
    {
        $moiMoi = new MenuDish($this->starter, null, 'Moi moi', null, [], [], 0);
        $sauce = new MenuDishChoice($moiMoi, 'Which sauce?', 1, true, 0);
        $spice = new MenuDishChoice($moiMoi, 'How hot?', 1, false, 1);
        $pepper = new MenuChoiceOption($sauce, 'Pepper sauce', [], 0);
        $tomato = new MenuChoiceOption($sauce, 'Tomato sauce', [], 1);
        $soup = new MenuDish($this->starter, null, 'Pepper soup', null, [], [], 1);
        $goat = new MenuDishVariant($soup, 'Goat', false, [], [], null, 0);
        $fish = new MenuDishVariant($soup, 'Fish', false, [], [], null, 1);
        $akara = new MenuDish($this->starter, null, 'Akara', null, [], [], 2);
        Iter\apply([$moiMoi, $sauce, $spice, $pepper, $tomato, new MenuChoiceOption($spice, 'Mild', [], 0), $soup, $goat, $fish, $akara], static fn (object $row) => self::em()->persist($row));
        $moiMoi->listItems([['kind' => 'fixed', 'name' => 'Moi moi'], ['kind' => 'choice', 'choiceId' => $sauce->getId()->toRfc4122()]]);
        $soup->listItems([['kind' => 'variants']]);
        self::em()->flush();
        $this->startService();
        $this->post('/fires', ['course' => $this->courseId($this->starter)]);
        $menu = '/api/events/' . $this->event->getId()->toRfc4122() . '/menu';
        $sauceSent = static fn (array $options, string $question = 'Which sauce?'): array => ['question' => $question, 'options' => $options, 'pick' => 1, 'required' => true];
        $kept = [['id' => $pepper->getId()->toRfc4122(), 'name' => 'Pepper sauce', 'containsNone' => true], ['id' => $tomato->getId()->toRfc4122(), 'name' => 'Tomato sauce', 'containsNone' => true]];
        $refused = [
            'remove a choice that is an item' => ['DELETE', '/choices/' . $sauce->getId()->toRfc4122(), null],
            'add an option' => ['PUT', '/choices/' . $sauce->getId()->toRfc4122(), $sauceSent([...$kept, ['name' => 'Ofada sauce', 'containsNone' => true]])],
            'remove an option' => ['PUT', '/choices/' . $sauce->getId()->toRfc4122(), $sauceSent([$kept[0]])],
            'rename an option' => ['PUT', '/choices/' . $sauce->getId()->toRfc4122(), $sauceSent([$kept[0], [...$kept[1], 'name' => 'Stew']])],
            'fold the variants' => ['DELETE', '/variants/' . $fish->getId()->toRfc4122(), null],
            'add a variant' => ['POST', '/dishes/' . $soup->getId()->toRfc4122() . '/variants', ['variants' => [['name' => 'Chicken', 'for' => 'everyone', 'containsNone' => true]]]],
            'rename a variant' => ['PUT', '/variants/' . $goat->getId()->toRfc4122(), ['name' => 'Goat meat', 'for' => 'everyone', 'containsNone' => true]],
            'add a dish' => ['POST', '/courses/' . $this->courseId($this->starter) . '/dishes', ['name' => 'Suya', 'containsNone' => true, 'onlyForEvent' => true]],
            'remove a dish' => ['DELETE', '/dishes/' . $akara->getId()->toRfc4122(), null],
            'rename a dish with no items' => ['PUT', '/dishes/' . $akara->getId()->toRfc4122(), ['name' => 'Akara balls', 'containsNone' => true]],
            'delete the course' => ['DELETE', '/courses/' . $this->courseId($this->starter), null],
        ];

        foreach ($refused as $what => [$method, $path, $body]) {
            $this->as($method, $menu . $path, $body);
            self::assertSame([409, ErrorCode::CourseFired->type()], [$this->statusCode(), $this->last()['type'] ?? null], $what . ' ' . Json\encode($this->last()));
        }

        $this->as('PUT', $menu . '/choices/' . $sauce->getId()->toRfc4122(), $sauceSent($kept, 'Which sauce would you like?'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as('PUT', $menu . '/dishes/' . $akara->getId()->toRfc4122(), ['name' => 'Akara', 'allergens' => ['peanuts']]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as('DELETE', $menu . '/choices/' . $spice->getId()->toRfc4122());
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $items = Type\shape(['menu' => Type\shape(['courses' => Type\vec(Type\shape(['id' => Type\string(), 'items' => Type\vec(Type\string())], true))], true)], true)->coerce($this->last())['menu']['courses'];
        $starter = Iter\search($items, fn (array $course): bool => $course['id'] === $this->courseId($this->starter)) ?? self::fail('no starter');
        self::assertSame(['Moi moi', 'Pepper sauce', 'Tomato sauce', 'Goat', 'Fish', 'Akara', 'Puff puff'], $starter['items']);
    }

    /** The clients parse this fixture (packages/api-client), so a change to the room's shape fails here until both agree. */
    #[Test]
    public function theRoomAndAFireAnswerAsTheClientsFixtureHasThem(): void
    {
        $this->startService();
        $this->arrive('Adaeze Obi', 'Femi Ojo');
        $fired = $this->post('/fires', ['course' => $this->courseId($this->starter)]);
        $this->serve($this->starter, 'Adaeze Obi');
        $this->put('/courses/' . $this->courseId() . '/suggest-at', ['percent' => 50]);
        $this->linkedItemStarts($this->dessert);
        $room = $this->as('GET', $this->path(''));
        $fixture = Type\mixed_dict()->coerce(Json\decode(File\read(\dirname(__DIR__, 2) . '/Fixtures/ServiceRoom/room.json')));

        self::assertSame(self::shapeOf($fixture['room'] ?? null), self::shapeOf($room['room'] ?? null));
        self::assertSame(self::shapeOf($fixture['result'] ?? null), self::shapeOf(self::fireResult($fired)));
    }

    #[Test]
    public function eachControlIsAuditedAndTheRoomIsPublished(): void
    {
        $this->startService();
        $this->post('/fires', ['course' => $this->courseId($this->starter)]);
        $this->put('/courses/' . $this->courseId() . '/suggest-at', ['percent' => 60]);
        $this->post('/next-course');
        $this->post('/end');

        self::assertSame(
            ['service.started', 'service.fired', 'service.suggest_at', 'service.next_course', 'service.ended'],
            Type\vec(Type\string())->coerce($this->db()->fetchFirstColumn("SELECT action FROM audit_entries WHERE action LIKE 'service.%' ORDER BY occurred_at, id")),
        );
        $rooms = Vec\filter($this->published(), static fn (array $message): bool => 'room' === ($message['type'] ?? null));
        self::assertGreaterThanOrEqual(5, Iter\count($rooms));
    }

    #[Test]
    public function withoutServiceManageTheControlsAreRefusedAndTheCuesAreLeftOut(): void
    {
        $this->startService();
        $waiter = $this->account('waiter@ire.events', 'Kemi Ade');

        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $waiter]) as $email) {
            $email->setVerifiedAt(new DateTimeImmutable('2027-03-01T12:00:00Z'));
        }

        self::em()->flush();
        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/people', ['address' => 'waiter@ire.events', 'role' => 'can_work_floor']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->caller = $waiter;

        foreach (['/start', '/next-course', '/end', '/courses/' . $this->courseId() . '/not-yet'] as $path) {
            $this->post($path);
            $this->assertRefused(403, ErrorCode::PermissionRequired->type());
        }

        $room = $this->room($this->as('GET', $this->path('')));
        self::assertSame(200, $this->statusCode());
        self::assertNull($room['suggestion']);
        self::assertNull($room['prompt']);
    }

    #[Test]
    public function anotherOrganisationsEventIsNotFound(): void
    {
        $this->caller = $this->account('stranger@elsewhere.events', 'Tunde Bello');

        $this->post('/start');

        self::assertSame(404, $this->statusCode());
    }

    private function liveEvent(): Event
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');

        if (EventStatus::Live !== $event->getStatus()) {
            $event->makeLive(new DateTimeImmutable('2027-03-06T12:00:00Z'));
            self::em()->flush();
        }

        return $event;
    }

    private function managerResetAfterARefusal(): void
    {
        Type\instance_of(ManagerRegistry::class)->coerce(self::getContainer()->get('doctrine'))->resetManager();
    }

    private function startService(): void
    {
        $this->liveEvent();
        $this->post('/start');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function suggestingMain(): void
    {
        $this->startService();
        $this->arrive('Adaeze Obi', 'Femi Ojo');
        $this->post('/fires', ['course' => $this->courseId($this->starter)]);
        $this->serve($this->starter, 'Adaeze Obi');
        $this->put('/courses/' . $this->courseId() . '/suggest-at', ['percent' => 50]);
        self::assertNotNull($this->room($this->last())['suggestion']);
    }

    private function linkedItemStarts(MenuCourse $course): void
    {
        $course = self::em()->find(MenuCourse::class, $course->getId()) ?? self::fail('no course');
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $item = new ScheduleItem($event, 'Main course', new DateTimeImmutable('2027-03-06T18:00:00Z'), self::em()->find(User::class, $this->owner->getId()));
        $item->linkCourse($course);
        $item->setStartedAt(new DateTimeImmutable('2027-03-06T18:59:00Z'));
        self::em()->persist($item);
        self::em()->flush();
    }

    private function serve(MenuCourse $course, string $name): void
    {
        $this->db()->executeStatement('UPDATE service_plates SET stage = :served WHERE course_id = :course AND guest_id = :guest', [
            'served' => PlateStage::Served->value,
            'course' => $course->getId()->toRfc4122(),
            'guest' => $this->guests[$name]->getId()->toRfc4122(),
        ]);
        self::em()->clear();
    }

    private function orderPlate(MenuCourse $course, string $name): ServicePlate
    {
        $id = Type\string()->coerce($this->db()->fetchOne('SELECT id FROM service_plates WHERE course_id = :course AND guest_id = :guest AND is_order', [
            'course' => $course->getId()->toRfc4122(),
            'guest' => $this->guests[$name]->getId()->toRfc4122(),
        ]));

        return self::em()->find(ServicePlate::class, $id) ?? self::fail('no order');
    }

    private function ordersOf(MenuCourse $course): int
    {
        return Type\int()->coerce($this->db()->fetchOne('SELECT COUNT(*) FROM service_plates WHERE is_order AND course_id = :course', ['course' => $course->getId()->toRfc4122()]));
    }

    private function rowsIn(string $table): int
    {
        return Type\int()->coerce($this->db()->fetchOne('SELECT COUNT(*) FROM ' . $table));
    }

    private function path(string $rest): string
    {
        return '/api/events/' . $this->event->getId()->toRfc4122() . '/service' . $rest;
    }

    /**
     * @param array<array-key, mixed> $body
     *
     * @return array<array-key, mixed>
     */
    private function room(array $body): array
    {
        return Type\mixed_dict()->coerce($body['room'] ?? self::fail(Json\encode($body)));
    }

    /**
     * @param array<array-key, mixed> $body
     *
     * @return array<array-key, mixed>
     */
    private static function fireResult(array $body): array
    {
        return Type\mixed_dict()->coerce($body['result'] ?? self::fail(Json\encode($body)));
    }

    /** Each key with the shape of its value, a list by its first entry; an empty dict and an empty list read alike, as PHP encodes them. */
    private static function shapeOf(mixed $value): mixed
    {
        if (!\is_array($value)) {
            return \get_debug_type($value);
        }

        if ([] === $value) {
            return 'empty';
        }

        if (\array_is_list($value)) {
            return [self::shapeOf($value[0])];
        }

        if (Iter\all(Vec\keys($value), static fn (int|string $key): bool => Uuid::isValid((string) $key))) {
            return ['{id}' => self::shapeOf(Vec\values($value)[0])];
        }

        return Dict\map($value, self::shapeOf(...));
    }

    /** @return list<array<array-key, mixed>> */
    private function published(): array
    {
        return Vec\map(self::service(RecordingHub::class)->published, static fn (Update $update): array => Type\mixed_dict()->coerce(Json\decode($update->getData())));
    }
}
