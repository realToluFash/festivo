<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

final class SeatingFeaturesTest extends ApiTestCase
{
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = $this->account('owner@ire.events');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEvent($this->owner, $this->organisation);
        $this->as($this->owner, 'POST', $this->plan(), ['roomName' => 'Main hall', 'widthCm' => 2400, 'lengthCm' => 1800]);
        self::assertSame(201, $this->statusCode());
    }

    /** @return iterable<string, array{string, ?string, string, int, int}> */
    public static function kinds(): iterable
    {
        yield 'stage' => ['stage', null, 'rectangle', 600, 300];
        yield 'dance floor' => ['dance_floor', null, 'rectangle', 500, 500];
        yield 'bar' => ['bar', null, 'rectangle', 300, 80];
        yield 'exit' => ['exit', null, 'rectangle', 160, 30];
        yield 'pillar' => ['pillar', null, 'oval', 50, 50];
        yield 'area' => ['area', 'Cake table', 'rectangle', 150, 150];
    }

    #[Test]
    #[DataProvider('kinds')]
    public function eachKindIsAddedAtItsStartingSizeInTheRoomsCentre(string $kind, ?string $name, string $shape, int $widthCm, int $lengthCm): void
    {
        $answer = $this->as($this->owner, 'POST', $this->features(), ['kind' => $kind, 'name' => $name]);
        $feature = $this->featureOf($answer);

        self::assertSame(201, $this->statusCode());
        self::assertTrue($answer['atCentre'] ?? null);
        self::assertSame([$kind, $name, $shape, $widthCm, $lengthCm, 0, 1200, 900], $this->pick($feature, 'kind', 'name', 'shape', 'widthCm', 'lengthCm', 'rotation', 'xCm', 'yCm'));
        self::assertSame('Person', $feature['changedBy']);
    }

    #[Test]
    public function anAreaNeedsANameAndNoNameIsLongerThanFortyCharacters(): void
    {
        $this->as($this->owner, 'POST', $this->features(), ['kind' => 'area', 'name' => '   ']);
        self::assertSame(422, $this->statusCode());
        self::assertSame(self::wordsOf('validation.seating_area_name_required'), $this->violation('name'));

        $this->as($this->owner, 'POST', $this->features(), ['kind' => 'area']);
        self::assertSame(self::wordsOf('validation.seating_area_name_required'), $this->violation('name'));

        foreach (['area', 'bar'] as $kind) {
            $this->as($this->owner, 'POST', $this->features(), ['kind' => $kind, 'name' => Str\repeat('a', 41)]);
            self::assertSame(422, $this->statusCode(), $kind);
            self::assertSame(self::wordsOf('validation.seating_feature_name_too_long', ['{count}' => 40]), $this->violation('name'), $kind);
        }

        self::assertSame([], $this->featuresNow());
        self::assertSame(Str\repeat('a', 40), $this->add('area', Str\repeat('a', 40))['name']);
        self::assertNull($this->add('bar', '  ')['name']);
    }

    #[Test]
    public function aFeatureLandsOnTheNearestFreeFloorWhenTheCentreIsTaken(): void
    {
        $this->add('stage');

        $answer = $this->as($this->owner, 'POST', $this->features(), ['kind' => 'bar']);

        self::assertFalse($answer['atCentre'] ?? null);
        self::assertSame([1200, 1150], $this->pick($this->featureOf($answer), 'xCm', 'yCm'), 'the stage reaches down to 1050, the bar is 80 deep and keeps 30 clear, on a 50 grid; below before above, as tables');
    }

    #[Test]
    public function aFeatureKeepsClearOfATableAndItsChairs(): void
    {
        $this->as($this->owner, 'POST', $this->plan() . '/tables', ['shape' => 'round']);

        $answer = $this->as($this->owner, 'POST', $this->features(), ['kind' => 'pillar']);

        self::assertFalse($answer['atCentre'] ?? null);
        self::assertSame([1200, 1100], $this->pick($this->featureOf($answer), 'xCm', 'yCm'), 'the table and its chairs reach down to 1040');
    }

    /** @return iterable<string, array{string, array<string, string>|null, string, string, array{0: int, 1: int}, string}> */
    public static function placedByThePlan(): iterable
    {
        yield 'table' => ['tables', ['shape' => 'round'], 'tableId', 'tables', [1200, 1220], 'the stage reaches down to 1050 and the table and its chairs reach 140 from their centre'];
        yield 'row' => ['rows', null, 'rowId', 'rows', [1200, 1110], 'a row is 22 deep either side of its centre, 1102 on the 10 cm grid'];
        yield 'seat' => ['seats', null, 'seatId', 'singleSeats', [1200, 1110], 'a seat is 22 either side of its centre, 1102 on the 10 cm grid'];
    }

    /** @param array<string, string>|null $body */
    #[Test]
    #[DataProvider('placedByThePlan')]
    public function anAddedTableRowOrSeatKeepsThirtyCentimetresClearOfAFeatureAtTheCentre(string $path, ?array $body, string $idKey, string $listKey, array $at, string $why): void
    {
        $this->add('stage');

        $placed = $this->placedOf($this->as($this->owner, 'POST', $this->plan() . '/' . $path, $body), $idKey, $listKey);

        self::assertSame(201, $this->statusCode());
        self::assertSame($at, $this->pick($placed, 'xCm', 'yCm'), $why . ', 30 clear below the stage, below before above');
    }

    #[Test]
    public function aDuplicatedTableKeepsThirtyCentimetresClearOfAFeature(): void
    {
        $this->add('stage');
        $table = $this->tableOf($this->as($this->owner, 'POST', $this->plan() . '/tables', ['shape' => 'round']));
        $moved = $this->as($this->owner, 'PATCH', $this->plan() . '/furniture', ['items' => [['kind' => 'table', 'id' => $table['id'], 'version' => $table['version'], 'xCm' => 1200, 'yCm' => 300]]]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $original = $this->tableOf([...Type\dict(Type\string(), Type\mixed())->coerce($moved), 'tableId' => $table['id']]);

        $copy = $this->tableOf($this->as($this->owner, 'POST', $this->plan() . '/tables/' . Type\string()->coerce($original['id']) . '/duplicate', null, '"' . Type\int()->coerce($original['version']) . '"'));

        self::assertSame(201, $this->statusCode());
        self::assertSame([1530, 580], $this->pick($copy, 'xCm', 'yCm'), 'the copy would go to 1260, 720, on the stage; the nearest spot 30 clear of the stage and 46 clear of the original is up and to the right');
    }

    #[Test]
    public function aDuplicatedRowKeepsThirtyCentimetresClearOfAFeature(): void
    {
        $this->add('stage');
        $row = $this->placedOf($this->as($this->owner, 'POST', $this->plan() . '/rows'), 'rowId', 'rows');
        $moved = $this->as($this->owner, 'PATCH', $this->plan() . '/furniture', ['items' => [['kind' => 'row', 'id' => $row['id'], 'version' => $row['version'], 'xCm' => 1200, 'yCm' => 300]]]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $original = $this->placedOf([...Type\dict(Type\string(), Type\mixed())->coerce($moved), 'rowId' => $row['id']], 'rowId', 'rows');

        $copy = $this->placedOf($this->as($this->owner, 'POST', $this->plan() . '/rows/' . Type\string()->coerce($original['id']) . '/duplicate', null, '"' . Type\int()->coerce($original['version']) . '"'), 'rowId', 'rows');

        self::assertSame(201, $this->statusCode());
        self::assertSame([1260, 690], $this->pick($copy, 'xCm', 'yCm'), 'the copy would go to 1260, 720, its chairs reaching 742 onto the stage at 750 less 30; up to 698, 690 on the grid');
    }

    #[Test]
    public function featuresHoldNobodyAndLeaveTheCountsAlone(): void
    {
        $this->as($this->owner, 'POST', $this->plan() . '/tables', ['shape' => 'round']);
        $before = $this->planNow();

        foreach (['stage', 'dance_floor', 'bar', 'exit', 'pillar'] as $kind) {
            $this->add($kind);
        }

        $after = $this->planNow();
        self::assertSame($before['counts'], $after['counts']);
        self::assertSame($before['withoutSection'], $after['withoutSection']);
        self::assertCount(5, $this->featuresNow());
    }

    /** @return iterable<string, array{array<string, int>, ?string, ?string}> */
    public static function sizes(): iterable
    {
        yield 'too narrow' => [['widthCm' => 29], 'widthCm', 'validation.seating_feature_width_between'];
        yield 'the narrowest' => [['widthCm' => 30], null, null];
        yield 'as wide as the room' => [['widthCm' => 2400], null, null];
        yield 'wider than the room' => [['widthCm' => 2401], 'widthCm', 'validation.seating_feature_width_between'];
        yield 'too short' => [['lengthCm' => 29], 'lengthCm', 'validation.seating_feature_length_between'];
        yield 'as long as the room' => [['lengthCm' => 1800], null, null];
        yield 'longer than the room' => [['lengthCm' => 1801], 'lengthCm', 'validation.seating_feature_length_between'];
    }

    /** @param array<string, int> $fields */
    #[Test]
    #[DataProvider('sizes')]
    public function eachSideRunsFromThirtyCentimetresToTheRooms(array $fields, ?string $path, ?string $key): void
    {
        $bar = $this->add('bar');

        $this->as($this->owner, 'PATCH', $this->features() . '/' . $bar['id'], $fields, '"1"');

        if (null === $path || null === $key) {
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
            self::assertSame(Iter\first($fields), $this->featuresNow()[0][Iter\first_key($fields) ?? 'widthCm']);

            return;
        }

        self::assertSame(422, $this->statusCode());
        self::assertSame(self::wordsOf($key, ['{min}' => '30 cm', '{max}' => 'widthCm' === $path ? '24 m' : '18 m']), $this->violation($path));
        self::assertSame($bar, $this->featuresNow()[0]);
    }

    #[Test]
    public function aFeatureTurnsInFifteenDegreeSteps(): void
    {
        $pillar = $this->add('pillar');

        foreach ([20, 360, -15] as $rotation) {
            $this->as($this->owner, 'PATCH', $this->features() . '/' . $pillar['id'], ['rotation' => $rotation], '"1"');
            self::assertSame(422, $this->statusCode(), (string) $rotation);
            self::assertSame(self::wordsOf('validation.seating_table_rotation_steps'), $this->violation('rotation'));
        }

        self::assertSame([345, 'oval'], $this->pick($this->change($pillar, ['rotation' => 345, 'shape' => 'oval']), 'rotation', 'shape'));
    }

    /** @return iterable<string, array{string, ?string, array<string, mixed>, array<string, mixed>, string}> */
    public static function turnedOutside(): iterable
    {
        yield 'a bar as wide as the room, turned' => ['bar', null, ['widthCm' => 2400], ['rotation' => 90], 'The Bar'];
        yield 'a named bar' => ['bar', 'Cocktail bar', ['widthCm' => 2400], ['rotation' => 90], 'The Cocktail bar'];
        yield 'an area turned longer than the room' => ['area', 'Cake table', ['widthCm' => 2000], ['rotation' => 90], 'Cake table'];
        yield 'an oval stretched and turned' => ['pillar', null, ['widthCm' => 2000], ['rotation' => 90], 'The Pillar'];
    }

    /**
     * @param array<string, mixed> $first
     * @param array<string, mixed> $then
     */
    #[Test]
    #[DataProvider('turnedOutside')]
    public function aShapeThatWouldLeaveTheRoomIsRefusedOnItsRotation(string $kind, ?string $name, array $first, array $then, string $called): void
    {
        $feature = $this->add($kind, $name);
        $feature = $this->change($feature, $first);
        $this->as($this->owner, 'PATCH', $this->features() . '/' . Type\string()->coerce($feature['id']), $then, '"' . Type\int()->coerce($feature['version']) . '"');

        self::assertSame(422, $this->statusCode());
        self::assertSame(self::wordsOf('validation.seating_feature_outside_room', ['{name}' => $called]), $this->violation('rotation'));
        self::assertSame($feature, $this->featuresNow()[0]);
    }

    #[Test]
    public function theFurnituresStepMovesTurnsAndResizesAFeature(): void
    {
        $bar = $this->add('bar');
        $table = $this->tableOf($this->as($this->owner, 'POST', $this->plan() . '/tables', ['shape' => 'rectangular']));

        $this->as($this->owner, 'PATCH', $this->plan() . '/furniture', ['items' => [
            ['kind' => 'feature', 'id' => $bar['id'], 'version' => $bar['version'], 'xCm' => 400, 'yCm' => 200, 'rotation' => 90, 'widthCm' => 200, 'lengthCm' => 60],
            ['kind' => 'table', 'id' => $table['id'], 'version' => $table['version'], 'xCm' => 1500, 'yCm' => 1500],
        ]]);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([400, 200, 90, 200, 60], $this->pick($this->featuresNow()[0], 'xCm', 'yCm', 'rotation', 'widthCm', 'lengthCm'));
    }

    #[Test]
    public function theFurnituresStepRefusesAFeatureLeftOutsideTheRoomOrOneChangedSince(): void
    {
        $bar = $this->add('bar');

        $this->as($this->owner, 'PATCH', $this->plan() . '/furniture', ['items' => [['kind' => 'feature', 'id' => $bar['id'], 'version' => $bar['version'], 'xCm' => 2350, 'yCm' => 900]]]);
        self::assertSame(422, $this->statusCode());
        self::assertSame(self::wordsOf('validation.seating_outside_room', ['{name}' => 'The Bar']), $this->violation('items[0]'));

        $this->as($this->owner, 'PATCH', $this->plan() . '/furniture', ['items' => [['kind' => 'feature', 'id' => $bar['id'], 'version' => $bar['version'], 'xCm' => 1200, 'yCm' => 900, 'widthCm' => 2401]]]);
        self::assertSame(422, $this->statusCode());
        self::assertNotNull($this->violation('items[0].widthCm'));

        $this->change($bar, ['widthCm' => 200]);
        $this->as($this->owner, 'PATCH', $this->plan() . '/furniture', ['items' => [['kind' => 'feature', 'id' => $bar['id'], 'version' => $bar['version'], 'xCm' => 300, 'yCm' => 300]]]);
        self::assertSame(412, $this->statusCode());
        self::assertSame([$bar['id']], $this->last()['stale'] ?? null);
        self::assertSame([1200, 900], $this->pick($this->featuresNow()[0], 'xCm', 'yCm'));
    }

    #[Test]
    public function onlyTheFurnituresStepTakesAFeature(): void
    {
        $bar = $this->add('bar');
        $chosen = [['kind' => 'feature', 'id' => $bar['id'], 'version' => $bar['version']]];

        foreach ([
            ['PATCH', '/furniture/sections', ['items' => [[...$chosen[0], 'sectionId' => null]]]],
            ['POST', '/furniture/duplicate', ['items' => $chosen]],
            ['POST', '/furniture/delete', ['items' => $chosen]],
            ['PUT', '/chosen', ['chosen' => ['kind' => 'feature', 'id' => $bar['id']]]],
        ] as [$method, $path, $body]) {
            $this->as($this->owner, $method, $this->plan() . $path, $body);
            self::assertSame(422, $this->statusCode(), $path);
        }

        self::assertCount(1, $this->featuresNow());
    }

    #[Test]
    public function deleteTakesTheFeatureOutAndNeedsItsVersion(): void
    {
        $bar = $this->add('bar');
        $kept = $this->add('exit');
        $this->change($bar, ['name' => 'Cocktail bar']);

        $this->as($this->owner, 'DELETE', $this->features() . '/' . $bar['id'], null, '"1"');
        self::assertSame(412, $this->statusCode());
        self::assertSame('Person', $this->last()['changedBy'] ?? null);

        $this->as($this->owner, 'DELETE', $this->features() . '/' . $bar['id']);
        self::assertSame(428, $this->statusCode());

        $this->as($this->owner, 'DELETE', $this->features() . '/' . $bar['id'], null, '"2"');
        self::assertSame(200, $this->statusCode());
        self::assertSame([$kept['id']], Vec\map($this->featuresNow(), static fn (array $one): mixed => $one['id']));
    }

    #[Test]
    public function aStaleVersionIs412NamingWhoChangedItAndNoVersionIs428(): void
    {
        $bar = $this->add('bar');
        $this->change($bar, ['widthCm' => 200]);

        $this->as($this->owner, 'PATCH', $this->features() . '/' . $bar['id'], ['widthCm' => 250], '"1"');
        self::assertSame(412, $this->statusCode());
        self::assertSame('Person', $this->last()['changedBy'] ?? null);

        $this->as($this->owner, 'PATCH', $this->features() . '/' . $bar['id'], ['widthCm' => 250]);
        self::assertSame(428, $this->statusCode());
        self::assertSame(200, $this->featuresNow()[0]['widthCm']);
    }

    #[Test]
    public function everyFeatureChangeIsPublishedWholeOnTheEventsSeatingTopic(): void
    {
        $bar = $this->add('bar');
        self::assertSame([[$bar['id'], 300]], $this->publishedFeatures());

        $bar = $this->change($bar, ['widthCm' => 200]);
        self::assertSame([[$bar['id'], 200]], $this->publishedFeatures());

        $this->as($this->owner, 'DELETE', $this->features() . '/' . $bar['id'], null, '"' . $bar['version'] . '"');
        self::assertSame([], $this->publishedFeatures());
    }

    #[Test]
    public function aDuplicatedEventCopiesItsFeaturesAndDeletingThePlanDeletesThem(): void
    {
        $area = $this->change($this->add('area', 'Cake table'), ['rotation' => 45, 'shape' => 'oval']);

        $copy = Type\shape(['id' => Type\string()], true)->coerce($this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/duplicate', ['startsAt' => '2026-12-14T16:00'])['event'] ?? null)['id'];
        self::assertSame(201, $this->statusCode());
        $copied = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planOf($this->as($this->owner, 'GET', '/api/events/' . $copy . '/seating-plan'))['features']);
        self::assertCount(1, $copied);
        self::assertNotSame($area['id'], $copied[0]['id']);
        self::assertSame($this->pick($area, 'kind', 'name', 'shape', 'widthCm', 'lengthCm', 'rotation', 'xCm', 'yCm'), $this->pick($copied[0], 'kind', 'name', 'shape', 'widthCm', 'lengthCm', 'rotation', 'xCm', 'yCm'));

        $this->as($this->owner, 'DELETE', $this->plan());
        self::assertSame(200, $this->statusCode());
        $this->as($this->owner, 'POST', $this->plan(), ['widthCm' => 2400, 'lengthCm' => 1800]);
        self::assertSame([], $this->featuresNow());
    }

    #[Test]
    public function theRoomCannotShrinkPastAFeature(): void
    {
        $stage = $this->add('stage');

        $this->as($this->owner, 'PATCH', $this->plan(), ['widthCm' => 1400], '"1"');

        self::assertSame(409, $this->statusCode());
        self::assertSame([$stage['id']], $this->last()['outside'] ?? null);
    }

    /** @return iterable<string, array{EventRole}> */
    public static function readOnlyRoles(): iterable
    {
        yield 'Can view' => [EventRole::CanView];
        yield 'Can check guests in' => [EventRole::CanCheckIn];
    }

    #[Test]
    #[DataProvider('readOnlyRoles')]
    public function aReadOnlyRoleSeesTheFeaturesButCannotChangeThem(EventRole $role): void
    {
        $bar = $this->add('bar');
        $viewer = $this->member('ada@ire.events', $role);

        self::assertSame([$bar], Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planOf($this->as($viewer, 'GET', $this->plan()))['features']));

        foreach ([
            ['POST', $this->features(), ['kind' => 'stage']],
            ['PATCH', $this->features() . '/' . $bar['id'], ['widthCm' => 200]],
            ['DELETE', $this->features() . '/' . $bar['id'], null],
            ['PATCH', $this->plan() . '/furniture', ['items' => [['kind' => 'feature', 'id' => $bar['id'], 'version' => 1, 'xCm' => 300, 'yCm' => 300]]]],
        ] as [$method, $path, $body]) {
            $this->as($viewer, $method, $path, $body, '"1"');
            self::assertSame(403, $this->statusCode(), $method . ' ' . $path);
        }

        self::assertSame([$bar], $this->featuresNow());
    }

    #[Test]
    public function anotherOrganisationsFeatureIsNotFound(): void
    {
        $bar = $this->add('bar');
        $stranger = $this->account('stranger@else.where');
        $theirs = self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $theirEvent = $this->newEvent($stranger, $theirs);

        $this->as($stranger, 'PATCH', $this->features() . '/' . $bar['id'], ['widthCm' => 200], '"1"');
        self::assertSame(404, $this->statusCode());

        $this->as($stranger, 'POST', '/api/events/' . $theirEvent . '/seating-plan', ['widthCm' => 2400, 'lengthCm' => 1800]);
        foreach (['PATCH', 'DELETE'] as $method) {
            $this->as($stranger, $method, '/api/events/' . $theirEvent . '/seating-plan/features/' . $bar['id'], ['widthCm' => 200], '"1"');
            self::assertSame(404, $this->statusCode(), $method);
        }

        self::assertSame([$bar], $this->featuresNow());
    }

    /** @return array<string, mixed> */
    private function add(string $kind, ?string $name = null): array
    {
        $feature = $this->featureOf($this->as($this->owner, 'POST', $this->features(), ['kind' => $kind, ...null === $name ? [] : ['name' => $name]]));
        self::assertSame(201, $this->statusCode());

        return $feature;
    }

    /**
     * @param array<string, mixed> $feature
     * @param array<string, mixed> $fields
     *
     * @return array<string, mixed>
     */
    private function change(array $feature, array $fields): array
    {
        $changed = $this->featureOf($this->as($this->owner, 'PATCH', $this->features() . '/' . Type\string()->coerce($feature['id']), $fields, '"' . Type\int()->coerce($feature['version']) . '"'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $changed;
    }

    /** @return array<string, mixed> */
    private function featureOf(mixed $body): array
    {
        $id = Type\string()->coerce(Type\dict(Type\string(), Type\mixed())->coerce($body)['featureId'] ?? null);

        foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planOf($body)['features']) as $feature) {
            if ($feature['id'] === $id) {
                return $feature;
            }
        }

        self::fail('no feature ' . $id);
    }

    /** @return array<string, mixed> */
    private function tableOf(mixed $body): array
    {
        $id = Type\string()->coerce(Type\dict(Type\string(), Type\mixed())->coerce($body)['tableId'] ?? null);
        $tables = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planOf($body)['tables']);

        return Iter\first(Vec\filter($tables, static fn (array $table): bool => $table['id'] === $id)) ?? self::fail('no table');
    }

    /** @return array<string, mixed> */
    private function placedOf(mixed $body, string $idKey, string $listKey): array
    {
        $answer = Type\dict(Type\string(), Type\mixed())->coerce($body);
        $id = Type\string()->coerce($answer[$idKey] ?? null);
        $seating = Type\dict(Type\string(), Type\mixed())->coerce($answer['seating'] ?? null);
        $items = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce(Type\dict(Type\string(), Type\mixed())->coerce($seating['plan'] ?? null)[$listKey] ?? null);

        return Iter\first(Vec\filter($items, static fn (array $item): bool => $item['id'] === $id)) ?? self::fail('no ' . $idKey);
    }

    /** @return list<array{0: string, 1: int}> */
    private function publishedFeatures(): array
    {
        $updates = Vec\filter(self::service(RecordingHub::class)->published, fn (mixed $update): bool => $update->getTopics() === ['events/' . $this->eventId . '/seating'] && Str\contains($update->getData(), '"plan"'));
        $update = Iter\last($updates) ?? self::fail('nothing published');
        $published = Type\shape(['plan' => Type\shape(['features' => Type\vec(Type\shape(['id' => Type\string(), 'widthCm' => Type\int()], true))], true)], true)->coerce(Json\decode($update->getData()));

        return Vec\map($published['plan']['features'], static fn (array $one): array => [$one['id'], $one['widthCm']]);
    }

    /** @return list<array<string, mixed>> */
    private function featuresNow(): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planNow()['features']);
    }

    /** @return array{features: mixed, tables: mixed, counts: mixed, withoutSection: mixed, ...} */
    private function planNow(): array
    {
        return $this->planOf($this->as($this->owner, 'GET', $this->plan()));
    }

    /** @return array{features: mixed, tables: mixed, counts: mixed, withoutSection: mixed, ...} */
    private function planOf(mixed $body): array
    {
        $seating = Type\dict(Type\string(), Type\mixed())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($body)['seating'] ?? null);

        return Type\shape([
            'features' => Type\mixed(),
            'tables' => Type\mixed(),
            'counts' => Type\mixed(),
            'withoutSection' => Type\mixed(),
        ], true)->coerce($seating['plan'] ?? null);
    }

    /** @return list<mixed> */
    private function pick(mixed $item, string ...$keys): array
    {
        return Vec\values(Dict\select_keys(Type\dict(Type\string(), Type\mixed())->coerce($item), $keys));
    }

    /** @param array<string, int|string> $parameters */
    private static function wordsOf(string $key, array $parameters = []): string
    {
        return self::service(TranslatorInterface::class)->trans($key, $parameters, null, 'en');
    }

    private function newEvent(User $by, Organisation $organisation): string
    {
        $body = $this->as($by, 'POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2026-11-14T16:00',
            'endsAt' => '2026-11-15T02:00',
        ]);
        self::assertSame(201, $this->statusCode());

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function plan(): string
    {
        return '/api/events/' . $this->eventId . '/seating-plan';
    }

    private function features(): string
    {
        return $this->plan() . '/features';
    }

    private function violation(string $path): ?string
    {
        $violations = Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($this->last()['violations'] ?? []);

        foreach ($violations as $violation) {
            if ($violation['propertyPath'] === $path) {
                return $violation['message'];
            }
        }

        return null;
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, EventRole $on): User
    {
        $user = $this->account($address);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Member]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        self::onEvent($user, $this->eventId, $on);

        return $user;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null, ?string $ifMatch = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            ...null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch],
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
