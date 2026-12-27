<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\RunOfShow\ScheduleEditor;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\MenuCourse;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Dict;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** Move on the run of show (sc-3894): the places offered, the ripple, and Undo. */
final class ScheduleMoveTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    private int $keys = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:00Z'));
        $this->owner = $this->account('owner@ire.events', 'Ifeoma Nduka');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEvent('2027-03-06T16:00', '2027-03-07T02:00', 'Africa/Lagos');
        self::mockTime(new DateTimeImmutable('2027-03-06T18:30:00Z'));
    }

    #[Test]
    public function placedLaterTheItemStartsWhenTheOneBeforeItEndsAndTheSpanCloseUp(): void
    {
        $this->evening();

        $answer = $this->move('Cake', 'after', 'Dinner');

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame(3, $answer['moved'] ?? null);
        self::assertSame(['Dinner' => '19:00', 'Cake' => '20:00', 'Speeches' => '20:15', 'First dance' => '20:45'], $this->starts());
    }

    #[Test]
    public function placedAfterALaterItemThatItemMovesEarlierAndTheItemFollowsIt(): void
    {
        $this->evening();

        $this->move('Speeches', 'after', 'First dance');

        self::assertSame(200, $this->statusCode());
        self::assertSame(['Dinner' => '19:00', 'First dance' => '20:00', 'Speeches' => '20:15', 'Cake' => '20:45'], $this->starts());
    }

    #[Test]
    public function toTheStartTakesTheFirstItemsStart(): void
    {
        $this->evening();

        $this->move('Cake', 'start');

        self::assertSame(200, $this->statusCode());
        self::assertSame(['Cake' => '19:00', 'Dinner' => '19:15', 'Speeches' => '20:15', 'First dance' => '20:45'], $this->starts());
    }

    #[Test]
    public function toTheEndStartsWhenTheLastItemNowEnds(): void
    {
        $this->evening();

        $this->move('Dinner', 'end');

        self::assertSame(200, $this->statusCode());
        self::assertSame(['Speeches' => '19:00', 'First dance' => '19:30', 'Cake' => '19:45', 'Dinner' => '20:00'], $this->starts());
    }

    #[Test]
    #[TestWith([0])]
    #[TestWith([null])]
    public function anItemWithNoLengthLandsDirectlyAfterTheItemChosenAheadOfOneWithTheSameStart(?int $length): void
    {
        $this->evening();
        $this->add('Toast', '2027-03-06T21:00', $length);

        $answer = $this->move('Toast', 'after', 'Dinner');

        self::assertSame(1, $answer['moved'] ?? null);
        self::assertSame(['Dinner' => '19:00', 'Toast' => '20:00', 'Speeches' => '20:00', 'First dance' => '20:30', 'Cake' => '20:45'], $this->starts());

        $again = $this->move('Toast', 'after', 'Dinner');

        self::assertSame(409, $this->statusCode(), Json\encode($again));
        self::assertSame('https://soirely.com/errors/place_not_offered', $again['type'] ?? null);
    }

    #[Test]
    public function aMoveThatChangesOnlyTheOrderIsOfferedAndUndoPutsTheOrderBack(): void
    {
        $this->evening();
        $this->add('Toast', '2027-03-06T20:00', 0);
        self::assertSame(['Dinner' => '19:00', 'Speeches' => '20:00', 'Toast' => '20:00', 'First dance' => '20:30', 'Cake' => '20:45'], $this->starts());

        $moved = $this->move('Toast', 'after', 'Dinner');

        self::assertSame(200, $this->statusCode(), Json\encode($moved));
        self::assertSame(1, $moved['moved'] ?? null);
        self::assertSame(['Dinner' => '19:00', 'Toast' => '20:00', 'Speeches' => '20:00', 'First dance' => '20:30', 'Cake' => '20:45'], $this->starts());

        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/schedule/moves/undo', ['undo' => $moved['undo'] ?? null]);

        self::assertSame(200, $this->statusCode());
        self::assertSame(['Dinner' => '19:00', 'Speeches' => '20:00', 'Toast' => '20:00', 'First dance' => '20:30', 'Cake' => '20:45'], $this->starts());
        $toast = Vec\filter(
            self::em()->getRepository(AuditEntry::class)->findBy(['action' => ScheduleEditor::CHANGED]),
            fn (AuditEntry $entry): bool => $entry->getSubjectId()->toRfc4122() === $this->idOf('Toast'),
        );
        self::assertEqualsCanonicalizing([['tieOrder' => [1, 0]], ['tieOrder' => [0, 1]]], Vec\map($toast, static fn (AuditEntry $entry): array => $entry->getChanges()));
    }

    #[Test]
    public function aMoveChangesNoOtherItemsPlaceInTheOrderNotEvenOneTheRippleCarriesOntoItsStart(): void
    {
        $this->evening();
        $this->add('Toast', '2027-03-06T21:00', 0);
        $this->move('Toast', 'start');
        self::assertSame(200, $this->statusCode());
        self::assertSame(['Toast' => '19:00', 'Dinner' => '19:00', 'Speeches' => '20:00', 'First dance' => '20:30', 'Cake' => '20:45'], $this->starts());

        $moved = $this->move('Dinner', 'end');

        self::assertSame(200, $this->statusCode(), Json\encode($moved));
        self::assertSame(['Toast' => '19:00', 'Speeches' => '19:00', 'First dance' => '19:30', 'Cake' => '19:45', 'Dinner' => '20:00'], $this->starts());

        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/schedule/moves/undo', ['undo' => $moved['undo'] ?? null]);

        self::assertSame(200, $this->statusCode());
        self::assertSame(['Toast' => '19:00', 'Dinner' => '19:00', 'Speeches' => '20:00', 'First dance' => '20:30', 'Cake' => '20:45'], $this->starts());
    }

    #[Test]
    public function aNewItemOrOneWhoseStartIsEditedByHandGoesAfterTheItemsThatAlreadyStartThen(): void
    {
        $this->evening();
        $this->add('Toast', '2027-03-06T21:00', 0);
        $this->move('Toast', 'after', 'Dinner');
        self::assertSame(200, $this->statusCode());

        $this->add('Cue', '2027-03-06T20:00', 0);
        $this->as($this->owner, 'PUT', $this->items($this->idOf('Cake')), ['title' => 'Cake', 'startsAt' => '2027-03-06T20:00', 'lengthMinutes' => 15], ifMatch: '"1"');

        self::assertSame(200, $this->statusCode());
        self::assertSame(['Dinner' => '19:00', 'Toast' => '20:00', 'Speeches' => '20:00', 'Cue' => '20:00', 'Cake' => '20:00', 'First dance' => '20:30'], $this->starts());
    }

    #[Test]
    public function aFixedTimeItemKeepsItsStartAndTheMoveStillApplies(): void
    {
        $this->add('Dinner', '2027-03-06T19:00', 60);
        $this->add('Speeches', '2027-03-06T20:00', 30, fixed: true);
        $this->add('First dance', '2027-03-06T20:30', 15);
        $this->add('Cake', '2027-03-06T20:45', 15);

        $this->move('Cake', 'after', 'Dinner');

        self::assertSame(200, $this->statusCode());
        self::assertSame(['Dinner' => '19:00', 'Cake' => '20:00', 'Speeches' => '20:00', 'First dance' => '20:45'], $this->starts());
    }

    #[Test]
    public function aMoveThatWouldStartAnItemAfterTheEventIsRefusedNamingItAndChangesNothing(): void
    {
        $this->add('Last orders', '2027-03-07T01:00', 30);
        $this->add('Lights up', '2027-03-07T01:30', 0);
        $this->add('Carriages', '2027-03-07T01:45', 40);

        $refused = $this->move('Carriages', 'start');

        self::assertSame(422, $this->statusCode());
        self::assertSame('https://soirely.com/errors/move_outside', $refused['type'] ?? null);
        self::assertSame([['title' => 'Lights up', 'startsAt' => '2027-03-07T02:10']], Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($refused['movedOutside'] ?? null), static fn (array $one): array => ['title' => $one['title'], 'startsAt' => $one['startsAt']]));
        self::assertStringContainsString('before 05:00 the next morning', Type\string()->coerce($refused['detail'] ?? ''));
        self::assertSame(['Last orders' => '01:00', 'Lights up' => '01:30', 'Carriages' => '01:45'], $this->starts());
    }

    #[Test]
    public function aScheduleChangedAfterTheListWasShownIs412WithTheScheduleAsItStandsAndNothingMoves(): void
    {
        $this->evening();
        $seen = $this->seen();
        $speeches = $this->idOf('Speeches');
        $this->as($this->owner, 'PUT', $this->items($speeches), ['title' => 'Toasts', 'startsAt' => '2027-03-06T20:00', 'lengthMinutes' => 30], ifMatch: '"1"');
        self::assertSame(200, $this->statusCode());

        $refused = $this->as($this->owner, 'POST', $this->items($this->idOf('Cake')) . '/moves', ['to' => 'after', 'after' => $this->idOf('Dinner'), 'seen' => $seen]);

        self::assertSame(412, $this->statusCode());
        self::assertArrayHasKey('schedule', $refused);
        self::assertSame(['Dinner' => '19:00', 'Toasts' => '20:00', 'First dance' => '20:30', 'Cake' => '20:45'], $this->starts());
    }

    #[Test]
    #[TestWith(['started'])]
    #[TestWith(['deleted'])]
    #[TestWith(['now last'])]
    public function aChangeThatAlsoTookThePlaceAwayIs412NotARefusedPlace(string $change): void
    {
        $this->evening();
        $seen = $this->seen();
        $place = 'started' === $change ? 'Dinner' : 'Speeches';
        $after = $this->idOf($place);

        match ($change) {
            'started' => $this->press($this->idOf('Speeches'), 'start'),
            'deleted' => $this->as($this->owner, 'DELETE', $this->items($after)),
            default => $this->as($this->owner, 'PUT', $this->items($after), ['title' => 'Speeches', 'startsAt' => '2027-03-06T21:30', 'lengthMinutes' => 30], ifMatch: '"1"'),
        };
        $before = $this->starts();

        $refused = $this->as($this->owner, 'POST', $this->items($this->idOf('Cake')) . '/moves', ['to' => 'after', 'after' => $after, 'seen' => $seen]);

        self::assertSame(412, $this->statusCode(), Json\encode($refused));
        self::assertArrayHasKey('schedule', $refused);
        self::assertSame($before, $this->starts());
    }

    #[Test]
    public function aMovedItemDeletedFirstIs404(): void
    {
        $this->evening();
        $seen = $this->seen();
        $cake = $this->idOf('Cake');
        $this->as($this->owner, 'DELETE', $this->items($cake));
        $before = $this->starts();

        $refused = $this->as($this->owner, 'POST', $this->items($cake) . '/moves', ['to' => 'after', 'after' => $this->idOf('Dinner'), 'seen' => $seen]);

        self::assertSame(404, $this->statusCode(), Json\encode($refused));
        self::assertSame($before, $this->starts());
    }

    #[Test]
    public function withoutManageThereIsNoMove(): void
    {
        $this->evening();
        $viewer = $this->member('viewer@ire.events', 'Kemi Ade', EventRole::CanView);

        $this->as($viewer, 'POST', $this->items($this->idOf('Cake')) . '/moves', ['to' => 'after', 'after' => $this->idOf('Dinner'), 'seen' => $this->seen()]);

        self::assertSame(403, $this->statusCode());
        self::assertSame('20:45', $this->starts()['Cake']);
    }

    #[Test]
    #[TestWith(['start'])]
    #[TestWith(['done'])]
    #[TestWith(['skip'])]
    public function anItemDoneRunningOrSkippedIsRefused(string $state): void
    {
        $this->evening();
        $dinner = $this->idOf('Dinner');
        $this->press($dinner, 'skip' === $state ? 'skip' : 'start');

        if ('done' === $state) {
            $this->press($dinner, 'done');
        }

        $refused = $this->move('Dinner', 'end');

        self::assertSame(409, $this->statusCode(), Json\encode($refused));
        self::assertSame('https://soirely.com/errors/item_started', $refused['type'] ?? null);
        self::assertSame('19:00', $this->starts()['Dinner']);
    }

    #[Test]
    public function anItemAnOutOfOrderStartPassedOverHasNoPlace(): void
    {
        $this->evening();
        $this->press($this->idOf('Speeches'), 'start');

        foreach ([['end', null], ['after', 'First dance'], ['after', 'Speeches']] as [$to, $after]) {
            $refused = $this->move('Dinner', $to, $after);
            self::assertSame(409, $this->statusCode());
            self::assertSame('https://soirely.com/errors/place_not_offered', $refused['type'] ?? null);
        }

        self::assertSame(['Dinner' => '19:00', 'Speeches' => '20:00', 'First dance' => '20:30', 'Cake' => '20:45'], $this->starts());
    }

    #[Test]
    public function onceSomethingHasStartedThereIsNoToTheStartAndNoPlaceBeforeIt(): void
    {
        $this->evening();
        $this->press($this->idOf('Speeches'), 'start');

        $this->move('Cake', 'start');
        self::assertSame(409, $this->statusCode());
        $this->move('Cake', 'after', 'Dinner');
        self::assertSame(409, $this->statusCode());

        $this->move('Cake', 'after', 'Speeches');
        self::assertSame(200, $this->statusCode());
        self::assertSame(['Dinner' => '19:00', 'Speeches' => '20:00', 'Cake' => '20:30', 'First dance' => '20:45'], $this->starts());
    }

    #[Test]
    #[TestWith(['after', 'Speeches'])]
    #[TestWith(['after', 'Cake'])]
    #[TestWith(['after', 'First dance'])]
    public function aPlaceWhereNothingWouldChangeOrThatToTheEndCoversIsNotOffered(string $to, ?string $after): void
    {
        $this->evening();

        $this->move('First dance', $to, $after);

        self::assertSame(409, $this->statusCode());
        self::assertSame(['Dinner' => '19:00', 'Speeches' => '20:00', 'First dance' => '20:30', 'Cake' => '20:45'], $this->starts());
    }

    #[Test]
    public function aMoveStaysOnItsOwnTrack(): void
    {
        $this->evening();
        $carriages = $this->add('Carriages', '2027-03-06T20:00', 15, place: 'Foyer');

        $refused = $this->as($this->owner, 'POST', $this->items($this->idOf('Cake')) . '/moves', ['to' => 'after', 'after' => $carriages, 'seen' => $this->seen()]);

        self::assertSame(409, $this->statusCode());
        self::assertSame('https://soirely.com/errors/place_not_offered', $refused['type'] ?? null);
    }

    #[Test]
    public function undoRestoresEveryStartTheMoveChanged(): void
    {
        $this->evening();
        $moved = $this->move('Cake', 'after', 'Dinner');

        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/schedule/moves/undo', ['undo' => $moved['undo'] ?? null]);

        self::assertSame(200, $this->statusCode());
        self::assertSame(['Dinner' => '19:00', 'Speeches' => '20:00', 'First dance' => '20:30', 'Cake' => '20:45'], $this->starts());
    }

    #[Test]
    #[TestWith(['edited'])]
    #[TestWith(['started'])]
    #[TestWith(['deleted'])]
    public function undoAfterALaterChangeRestoresNothingAndTheMoveStands(string $change): void
    {
        $this->evening();
        $moved = $this->move('Cake', 'after', 'Dinner');
        $cake = $this->idOf('Cake');

        match ($change) {
            'edited' => $this->as($this->owner, 'PUT', $this->items($cake), ['title' => 'Cake', 'startsAt' => '2027-03-06T20:05', 'lengthMinutes' => 15], ifMatch: '"2"'),
            'started' => $this->press($cake, 'start'),
            default => $this->as($this->owner, 'DELETE', $this->items($cake)),
        };
        $before = $this->starts();

        $refused = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/schedule/moves/undo', ['undo' => $moved['undo'] ?? null]);

        self::assertSame(409, $this->statusCode(), Json\encode($refused));
        self::assertSame('https://soirely.com/errors/move_undo_stale', $refused['type'] ?? null);
        self::assertSame($cake, $refused['changedItem'] ?? null);
        self::assertSame($before, $this->starts());
    }

    #[Test]
    #[TestWith(['edited'])]
    #[TestWith(['deleted'])]
    public function undoAfterTheMovedItemChangedRestoresNothingEvenWhenTheMoveKeptItsPlace(string $change): void
    {
        $this->add('Arrivals', '2027-03-06T19:00', null);
        $this->add('Grace', '2027-03-06T19:00', null);
        $this->add('Welcome', '2027-03-06T19:00', null);
        $this->as($this->owner, 'DELETE', $this->items($this->idOf('Arrivals')));
        $grace = $this->idOf('Grace');

        $moved = $this->move('Grace', 'end');

        self::assertSame(200, $this->statusCode(), Json\encode($moved));
        self::assertSame(['Welcome' => '19:00', 'Grace' => '19:00'], $this->starts());
        self::assertContains($grace, Vec\map(Type\vec(Type\shape(['id' => Type\string()], true))->coerce($moved['undo'] ?? null), static fn (array $one): string => $one['id']));

        match ($change) {
            'edited' => $this->as($this->owner, 'PUT', $this->items($grace), ['title' => 'Grace said', 'startsAt' => '2027-03-06T19:00', 'lengthMinutes' => null], ifMatch: '"1"'),
            default => $this->as($this->owner, 'DELETE', $this->items($grace)),
        };
        self::assertLessThan(300, $this->statusCode());
        $before = $this->starts();

        $refused = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/schedule/moves/undo', ['undo' => $moved['undo'] ?? null]);

        self::assertSame(409, $this->statusCode(), Json\encode($refused));
        self::assertSame('https://soirely.com/errors/move_undo_stale', $refused['type'] ?? null);
        self::assertSame($grace, $refused['changedItem'] ?? null);
        self::assertSame($before, $this->starts());
    }

    #[Test]
    #[TestWith([0, ['Drinks', 'Photos', 'Toast']])]
    #[TestWith([1, ['Photos', 'Drinks', 'Toast']])]
    #[TestWith([2, ['Photos', 'Toast', 'Drinks']])]
    #[TestWith([9, ['Photos', 'Toast', 'Drinks']])]
    public function anItemAddedBackAfterADeleteTakesThePlaceAmongTiesItIsSent(int $amongTies, array $order): void
    {
        $this->add('Drinks', '2027-03-06T19:00', null);
        $this->add('Photos', '2027-03-06T19:00', null);
        $this->add('Toast', '2027-03-06T19:00', null);
        $this->as($this->owner, 'DELETE', $this->items($this->idOf('Drinks')));

        $answer = $this->as($this->owner, 'POST', $this->items(), ['title' => 'Drinks', 'startsAt' => '2027-03-06T19:00', 'lengthMinutes' => null, 'amongTies' => $amongTies]);

        self::assertSame(201, $this->statusCode(), Json\encode($answer));
        self::assertSame($order, Vec\keys($this->starts()));

        $this->add('Cue', '2027-03-06T19:00', null);
        self::assertSame([...$order, 'Cue'], Vec\keys($this->starts()));
    }

    #[Test]
    #[TestWith([-1])]
    #[TestWith([200])]
    public function anItemIsNotAddedAtAPlaceAmongTiesNoTrackCouldHold(int $amongTies): void
    {
        $refused = $this->as($this->owner, 'POST', $this->items(), ['title' => 'Drinks', 'startsAt' => '2027-03-06T19:00', 'lengthMinutes' => null, 'amongTies' => $amongTies]);

        self::assertSame(422, $this->statusCode(), Json\encode($refused));
        self::assertSame('https://soirely.com/errors/validation_failed', $refused['type'] ?? null);
        self::assertSame([], $this->starts());
    }

    #[Test]
    #[TestWith(['2027-03-13T20:45'])]
    #[TestWith(['2027-02-31T20:45'])]
    #[TestWith(['not a date'])]
    public function undoRefusesAStartTheFormWouldRefuse(string $startsAt): void
    {
        $this->evening();
        $moved = $this->move('Cake', 'after', 'Dinner');
        $undo = Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($moved['undo'] ?? null), static fn (array $one): array => [...$one, 'startsAt' => $startsAt]);
        $before = $this->starts();

        $refused = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/schedule/moves/undo', ['undo' => $undo]);

        self::assertSame(422, $this->statusCode(), Json\encode($refused));
        self::assertSame('https://soirely.com/errors/validation_failed', $refused['type'] ?? null);
        self::assertSame($before, $this->starts());
    }

    #[Test]
    #[TestWith([-1])]
    #[TestWith([200])]
    #[TestWith([4294967296])]
    public function undoRefusesAPlaceAmongTiesNoTrackCouldHold(int $tieOrder): void
    {
        $this->evening();
        $moved = $this->move('Cake', 'after', 'Dinner');
        $undo = Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($moved['undo'] ?? null), static fn (array $one): array => [...$one, 'tieOrder' => $tieOrder]);
        $before = $this->starts();

        $refused = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/schedule/moves/undo', ['undo' => $undo]);

        self::assertSame(422, $this->statusCode(), Json\encode($refused));
        self::assertSame('https://soirely.com/errors/validation_failed', $refused['type'] ?? null);
        self::assertSame($before, $this->starts());
    }

    #[Test]
    public function aLinkedCourseTakesTheMovedItemsNewStart(): void
    {
        $this->evening();
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $course = new MenuCourse($event, 'Cake', '20:45', 1);
        self::em()->persist($course);
        self::em()->flush();
        $cake = $this->idOf('Cake');
        $this->as($this->owner, 'PUT', $this->items($cake), ['title' => 'Cake', 'startsAt' => '2027-03-06T20:45', 'lengthMinutes' => 15, 'courseId' => $course->getId()->toRfc4122()], ifMatch: '"1"');
        self::assertSame(200, $this->statusCode());

        $this->move('Cake', 'after', 'Dinner');

        self::em()->clear();
        self::assertSame('20:00', (self::em()->find(MenuCourse::class, $course->getId()) ?? self::fail('no course'))->getServedAt());
    }

    #[Test]
    public function editingOneItemsTimeByHandStillChangesOnlyThatItem(): void
    {
        $this->evening();

        $this->as($this->owner, 'PUT', $this->items($this->idOf('Speeches')), ['title' => 'Speeches', 'startsAt' => '2027-03-06T20:10', 'lengthMinutes' => 30], ifMatch: '"1"');

        self::assertSame(['Dinner' => '19:00', 'Speeches' => '20:10', 'First dance' => '20:30', 'Cake' => '20:45'], $this->starts());
    }

    private function evening(): void
    {
        $this->add('Dinner', '2027-03-06T19:00', 60);
        $this->add('Speeches', '2027-03-06T20:00', 30);
        $this->add('First dance', '2027-03-06T20:30', 15);
        $this->add('Cake', '2027-03-06T20:45', 15);
    }

    private function add(string $title, string $startsAt, ?int $length, bool $fixed = false, ?string $place = null): string
    {
        $answer = $this->as($this->owner, 'POST', $this->items(), ['title' => $title, 'startsAt' => $startsAt, 'lengthMinutes' => $length, 'fixedTime' => $fixed, 'place' => $place]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\string()->coerce($answer['itemId'] ?? null);
    }

    /** @return array<string, mixed> */
    private function move(string $title, string $to, ?string $after = null): array
    {
        return $this->as($this->owner, 'POST', $this->items($this->idOf($title)) . '/moves', ['to' => $to, 'after' => null === $after ? null : $this->idOf($after), 'seen' => $this->seen()]);
    }

    private function press(string $id, string $kind): void
    {
        $this->as($this->owner, 'POST', $this->items($id) . '/presses', ['kind' => $kind], 'key-' . ++$this->keys);
        self::assertSame(200, $this->statusCode());
    }

    /** @return list<array{id: string, version: int}> every unplaced item, as the list was worked out from */
    private function seen(): array
    {
        return Vec\map(
            Vec\filter($this->scheduleItems(), static fn (array $item): bool => null === $item['place']),
            static fn (array $item): array => ['id' => Type\string()->coerce($item['id']), 'version' => Type\int()->coerce($item['version'])],
        );
    }

    /** @return array<string, string> each item's planned start, by title, in running order */
    private function starts(): array
    {
        return Dict\from_entries(Vec\map($this->scheduleItems(), static fn (array $item): array => [Type\string()->coerce($item['title']), Str\slice(Type\string()->coerce($item['startsAt']), 11, 5)]));
    }

    private function idOf(string $title): string
    {
        foreach ($this->scheduleItems() as $item) {
            if ($item['title'] === $title) {
                return Type\string()->coerce($item['id']);
            }
        }

        self::fail('no item ' . $title);
    }

    /** @return list<array<string, mixed>> */
    private function scheduleItems(): array
    {
        $answer = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/schedule');

        return Type\shape(['items' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce($answer['schedule'] ?? null)['items'];
    }

    private function newEvent(string $startsAt, string $endsAt, string $zone): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => $startsAt,
            'endsAt' => $endsAt,
            'timeZone' => $zone,
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function items(?string $id = null): string
    {
        return '/api/events/' . $this->eventId . '/schedule/items' . (null === $id ? '' : '/' . $id);
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, string $name, EventRole $on): User
    {
        $user = $this->account($address, $name);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => SeededRole::Member]) ?? self::fail('no role');
        self::em()->persist(new Membership($organisation, $user, $role, MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        self::onEvent($user, $this->eventId, $on);

        return $user;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null, ?string $key = null, ?string $ifMatch = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ] + (null === $key ? [] : ['HTTP_IDEMPOTENCY_KEY' => $key]) + (null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch]), content: null === $body ? null : Json\encode($body));

        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
