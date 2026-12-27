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
use App\Entity\ScheduleItem;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use DateTimeZone;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** Start from an earlier schedule (sc-206154). */
final class ScheduleStartFromTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $into;

    private string $source;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:00Z'));
        $this->owner = $this->account('owner@ire.events', 'Ifeoma Nduka');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->source = $this->newEvent('Ada and Tunde', '2027-03-06T16:00', '2027-03-07T02:00');
        $this->into = $this->newEvent('Bisi and Femi', '2027-05-15T18:00', '2027-05-16T02:00');
    }

    #[Test]
    public function theSameTypeIsListedFirstAndOnlyEarlierEventsWithAnItem(): void
    {
        $birthday = $this->newEvent('Chidi’s 30th', '2027-04-20T19:00', '2027-04-20T23:00', 'birthday');
        $spring = $this->newEvent('Spring wedding', '2027-04-10T14:00', '2027-04-10T23:00');
        $later = $this->newEvent('June wedding', '2027-06-12T14:00', '2027-06-12T23:00');
        $sameMoment = $this->newEvent('Another at once', '2027-05-15T18:00', '2027-05-16T02:00');
        $this->newEvent('Empty wedding', '2027-04-30T14:00', '2027-04-30T23:00');
        $deleted = $this->newEvent('Deleted wedding', '2027-04-29T14:00', '2027-04-29T23:00');

        foreach ([$this->source => '2027-03-06T16:00', $birthday => '2027-04-20T19:00', $spring => '2027-04-10T14:00', $later => '2027-06-12T14:00', $sameMoment => '2027-05-15T18:00', $deleted => '2027-04-29T14:00'] as $event => $startsAt) {
            $this->item($event, 'Doors', $startsAt);
        }

        self::em()->getConnection()->executeStatement('UPDATE events SET deleted_at = NOW() WHERE id = :id', ['id' => $deleted]);

        $list = $this->sources();

        self::assertTrue($list['typed']);
        self::assertSame([['same_type', ['Spring wedding', 'Ada and Tunde']], ['other_types', ['Chidi’s 30th']]], $this->names());
        self::assertSame(['id' => $spring, 'name' => 'Spring wedding', 'type' => 'wedding', 'startsOn' => '2027-04-10', 'city' => null, 'items' => 1], $list['groups'][0]['sources'][0]);
    }

    #[Test]
    public function anEventOfTypeOtherOrWithNoneOfItsTypeHasOneListNewestFirst(): void
    {
        $birthday = $this->newEvent('Chidi’s 30th', '2027-04-20T19:00', '2027-04-20T23:00', 'birthday');
        $this->item($this->source, 'Doors', '2027-03-06T16:00');
        $this->item($birthday, 'Doors', '2027-04-20T19:00');

        foreach (['other' => false, 'gala' => true] as $type => $typed) {
            $this->into = $this->newEvent('Launch', '2027-05-20T18:00', '2027-05-20T23:00', $type);
            $list = $this->sources();

            self::assertSame($typed, $list['typed'], $type);
            self::assertSame([['events', ['Chidi’s 30th', 'Ada and Tunde']]], $this->names(), $type);
        }
    }

    #[Test]
    public function eachStartKeepsItsClockOffsetFromItsEventsStart(): void
    {
        $this->item($this->source, 'Set-up', '2027-03-06T14:00');
        $this->item($this->source, 'Dinner', '2027-03-06T19:00', 90, 'Ballroom', 'Kitchen');
        $this->item($this->source, 'Last song', '2027-03-07T01:30');

        $preview = $this->preview();

        self::assertSame(200, $this->statusCode());
        self::assertFalse($preview['finished']);
        self::assertSame([
            ['Set-up', '2027-05-15T16:00:00+01:00', '2027-05-15', null],
            ['Dinner', '2027-05-15T21:00:00+01:00', '2027-05-15', null],
            ['Last song', '2027-05-16T03:30:00+01:00', '2027-05-15', 'it starts outside the event’s times'],
        ], Vec\map($preview['items'], static fn (array $one): array => [$one['title'], $one['startsAt'], $one['day'], $one['leftOut']]));
        self::assertSame(['id', 'title', 'startsAt', 'day', 'lengthMinutes', 'place', 'ownerRole', 'fixedTime', 'ranMinutes', 'leftOut'], Vec\keys($preview['items'][1]));
        self::assertSame([90, 'Ballroom', 'Kitchen'], [$preview['items'][1]['lengthMinutes'], $preview['items'][1]['place'], $preview['items'][1]['ownerRole']]);
    }

    /** @return iterable<string, array{string, string, string, string}> */
    public static function changesOfClocks(): iterable
    {
        yield 'a skipped 02:30 moves to 03:30' => ['2027-03-27T21:00', '2027-03-28T05:00', '2027-03-28T03:30:00+02:00', '2027-03-28 03:30:00'];
        yield 'a repeated 02:30 is the first' => ['2027-10-30T21:00', '2027-10-31T05:00', '2027-10-31T02:30:00+02:00', '2027-10-31 02:30:00'];
    }

    #[Test]
    #[DataProvider('changesOfClocks')]
    public function aStartOnAChangeOfClocksIsPreviewedAndSavedAsTheSameTime(string $startsAt, string $endsAt, string $shown, string $saved): void
    {
        $this->into = $this->newEvent('Boda', $startsAt, $endsAt, 'wedding', 'Europe/Madrid');
        $this->item($this->source, 'Taxis', '2027-03-06T21:30');

        $preview = $this->preview();
        self::assertSame([$shown], Vec\map($preview['items'], static fn (array $one): mixed => $one['startsAt']));

        $this->start($preview, $this->every());
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([$shown], Vec\map($this->schedule(), static fn (array $one): mixed => $one['startsAt']));
        self::assertSame($saved, self::em()->getConnection()->fetchOne('SELECT starts_at FROM schedule_items WHERE event_id = :id', ['id' => $this->into]));
    }

    /** @return iterable<string, array{string, string, ?int}> */
    public static function recorded(): iterable
    {
        yield '59 seconds' => ['18:00:00', '18:00:59', null];
        yield '1 minute' => ['18:00:00', '18:01:00', 1];
        yield 'part of a minute rounds up' => ['18:00:00', '18:46:10', 47];
        yield '720 minutes' => ['15:00:01', '+720 minutes', 720];
        yield '720 minutes and 1 second' => ['15:00:01', '+43201 seconds', null];
        yield 'at the event’s start' => ['15:00:00', '15:30:00', null];
        yield 'a second after it' => ['15:00:01', '15:30:01', 30];
        yield 'before it' => ['14:59:00', '15:30:00', null];
    }

    #[Test]
    #[DataProvider('recorded')]
    public function aRecordedLengthIsOfferedOnlyWhereItCanBeTrusted(string $from, string $to, ?int $ran): void
    {
        $started = new DateTimeImmutable('2027-03-06T' . $from . 'Z');
        $this->ran($this->item($this->source, 'Speeches', '2027-03-06T19:00', 30), $started, Str\starts_with($to, '+') ? $started->modify($to) : new DateTimeImmutable('2027-03-06T' . $to . 'Z'));
        $this->conclude();

        $preview = $this->preview();

        self::assertTrue($preview['finished']);
        self::assertSame([30, $ran], [$preview['items'][0]['lengthMinutes'], $preview['items'][0]['ranMinutes']]);
    }

    #[Test]
    public function anOpenEventASkippedItemAndOneNotFinishedOfferNoRecordedLength(): void
    {
        $started = new DateTimeImmutable('2027-03-06T18:00:00Z');
        $ended = new DateTimeImmutable('2027-03-06T18:47:00Z');
        $this->ran($this->item($this->source, 'Done', '2027-03-06T19:00'), $started, $ended);
        $this->ran($this->item($this->source, 'Not finished', '2027-03-06T20:00'), $started, null);
        $this->ran($this->item($this->source, 'Skipped', '2027-03-06T21:00'), $started, $ended, skipped: true);
        $this->item($this->source, 'Never started', '2027-03-06T22:00');
        $ran = fn (): array => Vec\map($this->preview()['items'], static fn (array $one): mixed => $one['ranMinutes']);

        self::assertSame([null, null, null, null], $ran());
        $this->conclude();
        self::assertSame([47, null, null, null], $ran());
    }

    #[Test]
    public function onlyTheChosenItemsAreAddedWithNothingOfTheEarlierNight(): void
    {
        $speeches = $this->item($this->source, 'Speeches', '2027-03-06T19:00', 30, 'Ballroom', 'MC');
        $this->ran($speeches, new DateTimeImmutable('2027-03-06T18:00:00Z'), new DateTimeImmutable('2027-03-06T18:47:00Z'));
        $dance = $this->item($this->source, 'First dance', '2027-03-06T20:00', 10, 'Ballroom', 'DJ');
        $this->ran($dance, new DateTimeImmutable('2027-03-06T19:00:00Z'), new DateTimeImmutable('2027-03-06T19:20:00Z'));
        $this->item($this->source, 'Cake', '2027-03-06T20:30');
        $this->conclude();
        $before = $this->schedule($this->source);
        self::assertSame(['Tunde Adebayo', 'Cue the band.', true, true], [$before[0]['ownerName'], $before[0]['note'], $before[0]['showToGuests'], null !== $before[0]['course']]);

        $answer = $this->start($this->preview(), [$speeches->getId()->toRfc4122() => true, $dance->getId()->toRfc4122() => false]);

        self::assertSame([201, 2], [$this->statusCode(), $answer['added'] ?? null], Json\encode($answer));
        $added = $this->schedule();
        self::assertSame([
            ['Speeches', '2027-05-15T21:00:00+01:00', 47, 'Ballroom', 'MC', true],
            ['First dance', '2027-05-15T22:00:00+01:00', 10, 'Ballroom', 'DJ', true],
        ], Vec\map($added, static fn (array $one): array => [$one['title'], $one['startsAt'], $one['lengthMinutes'], $one['place'], $one['ownerRole'], $one['fixedTime']]));

        foreach ($added as $one) {
            self::assertSame([null, null, null, false, null, null, false, false], [$one['ownerName'], $one['note'], $one['course'], $one['courseNotice'], $one['startedAt'], $one['endedAt'], $one['skipped'], $one['showToGuests']]);
        }

        self::assertSame($before, $this->schedule($this->source));
        $entries = self::em()->getRepository(AuditEntry::class)->findBy(['action' => ScheduleEditor::ADDED]);
        self::assertCount(2, $entries);
        self::assertSame([null, $this->source], $entries[0]->getChanges()['startedFrom'] ?? null);
        self::assertNotNull(self::service(RecordingHub::class)->lastOn('events/' . $this->into . '/schedule'));
    }

    #[Test]
    public function itemsThatStartTogetherKeepTheirOrder(): void
    {
        foreach (['Third' => 2, 'First' => 0, 'Second' => 1] as $title => $tie) {
            $this->item($this->source, $title, '2027-03-06T19:00')->placeAmongTies($tie);
        }

        self::em()->flush();
        $preview = $this->preview();
        $this->start($preview, $this->every());

        self::assertSame(['First', 'Second', 'Third'], Vec\map($this->schedule(), static fn (array $one): mixed => $one['title']));
    }

    #[Test]
    public function aConfirmationSentAgainAddsNothingTheSecondTime(): void
    {
        $this->item($this->source, 'Speeches', '2027-03-06T19:00');
        $preview = $this->preview();
        $this->start($preview, $this->every());
        self::assertSame(201, $this->statusCode());

        $refused = $this->start($preview, $this->every());

        self::assertSame([409, ErrorCode::ScheduleHasItems->type()], [$this->statusCode(), $refused['type'] ?? null]);
        self::assertCount(1, $this->schedule());
    }

    #[Test]
    public function aPreviewThatWouldDifferIsRefusedWithAFreshOne(): void
    {
        $speeches = $this->item($this->source, 'Speeches', '2027-03-06T19:00', 30)->getId()->toRfc4122();
        $changes = [
            'the item' => static fn () => self::em()->getConnection()->executeStatement("UPDATE schedule_items SET starts_at = starts_at + INTERVAL '15 minutes' WHERE id = :id", ['id' => $speeches]),
            'the new event’s start' => fn () => self::em()->getConnection()->executeStatement("UPDATE events SET starts_at = starts_at + INTERVAL '1 hour', starts_at_utc = starts_at_utc + INTERVAL '1 hour' WHERE id = :id", ['id' => $this->into]),
        ];

        foreach ($changes as $what => $change) {
            $preview = $this->preview();
            $change();
            self::em()->clear();

            $refused = $this->start($preview, $this->every());

            self::assertSame([409, ErrorCode::ScheduleSourceChanged->type()], [$this->statusCode(), $refused['type'] ?? null], $what);
            self::assertSame([], $this->schedule(), $what);
            self::assertEquals($this->preview(), $refused['preview'] ?? null, $what);
            self::assertNotSame($preview['seal'], $this->preview()['seal'], $what);
        }
    }

    #[Test]
    public function anEmptyOrIneligibleChoiceAddsNothing(): void
    {
        $dinner = $this->item($this->source, 'Dinner', '2027-03-06T19:00')->getId()->toRfc4122();
        $late = $this->item($this->source, 'Last song', '2027-03-07T01:30')->getId()->toRfc4122();
        $preview = $this->preview();
        $choices = [
            'nothing' => [],
            'one left out' => [$dinner => false, $late => false],
            'one not on the preview' => [$dinner => false, Uuid::v7()->toRfc4122() => false],
            'a length nobody recorded' => [$dinner => true],
        ];

        foreach ($choices as $what => $chosen) {
            $this->start($preview, $chosen);
            self::assertSame(422, $this->statusCode(), $what);
        }

        $this->as($this->owner, 'POST', $this->path($this->source) . '/start', ['seal' => $preview['seal'], 'items' => [['id' => $dinner, 'asItRan' => false], ['id' => $dinner, 'asItRan' => false]]]);
        self::assertSame(422, $this->statusCode(), 'one twice');
        self::assertSame([], $this->schedule());
    }

    #[Test]
    public function withoutManageOnTheNewEventEveryRouteIsRefused(): void
    {
        $this->item($this->source, 'Dinner', '2027-03-06T19:00');
        $viewer = $this->member('viewer@ire.events', 'Kemi Ade', EventRole::CanView, $this->into);
        self::onEvent($viewer, $this->source, EventRole::CanEdit);
        $outsider = $this->member('outsider@ire.events', 'Sade Bello', EventRole::CanEdit, $this->source);

        foreach ([[$viewer, 403], [$outsider, 404]] as [$user, $status]) {
            foreach ([['GET', $this->path()], ['GET', $this->path($this->source)], ['POST', $this->path($this->source) . '/start']] as [$method, $path]) {
                $this->as($user, $method, $path, 'POST' === $method ? ['seal' => '', 'items' => []] : null);
                self::assertSame($status, $this->statusCode(), $method . ' ' . $path);
            }
        }
    }

    #[Test]
    public function aSourceTheReaderCannotStartFromIsTheSame404AsAnUnknownOne(): void
    {
        $this->item($this->source, 'Dinner', '2027-03-06T19:00');
        $empty = $this->newEvent('Empty wedding', '2027-04-30T14:00', '2027-04-30T23:00');
        $later = $this->newEvent('June wedding', '2027-06-12T14:00', '2027-06-12T23:00');
        $this->item($later, 'Dinner', '2027-06-12T19:00');
        $editor = $this->member('editor@ire.events', 'Kemi Ade', EventRole::CanEdit, $this->into);
        $stranger = $this->account('stranger@elsewhere.events', 'Stranger');
        $elsewhere = self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();
        self::em()->persist(new Membership($elsewhere, self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), self::em()->getRepository(Role::class)->findOneBy(['organisation' => $elsewhere, 'seededAs' => SeededRole::Admin]) ?? self::fail('no role'), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        $theirs = $this->newEvent('Their wedding', '2027-03-06T16:00', '2027-03-07T02:00', organisation: $elsewhere, by: $stranger);
        $this->item($theirs, 'Dinner', '2027-03-06T19:00');

        self::assertSame([], $this->as($editor, 'GET', $this->path())['groups'] ?? null);
        self::assertSame([['same_type', ['Ada and Tunde']]], $this->names());
        $answers = [];

        foreach ([[$editor, $this->source], [$this->owner, $theirs], [$this->owner, $empty], [$this->owner, $later], [$this->owner, $this->into], [$this->owner, 'none'], [$this->owner, Uuid::v7()->toRfc4122()]] as [$user, $id]) {
            foreach ([['GET', ''], ['POST', '/start']] as [$method, $end]) {
                $answer = $this->as($user, $method, $this->path($id) . $end, 'POST' === $method ? ['seal' => '', 'items' => []] : null);
                self::assertSame(404, $this->statusCode(), $method . ' ' . $id);
                $answers[] = [$answer['type'] ?? null, $answer['title'] ?? null, $answer['detail'] ?? null];
            }
        }

        self::assertCount(1, Vec\unique_by($answers, static fn (array $one): string => Json\encode($one)));
    }

    private function item(string $eventId, string $title, string $startsAt, ?int $length = null, ?string $place = null, ?string $role = null): ScheduleItem
    {
        $event = self::em()->find(Event::class, $eventId) ?? self::fail('no event');
        $at = new DateTimeImmutable($startsAt, new DateTimeZone('UTC'));
        $item = new ScheduleItem($event, $title, $at, null);

        if (null !== $role) {
            $item->describe($title, $at, $length, $place, 'Tunde Adebayo', $role, 'Cue the band.', true, true, null);
            $course = new MenuCourse($event, $title, null, self::em()->getRepository(MenuCourse::class)->count(['event' => $event]));
            self::em()->persist($course);
            $item->linkCourse($course);
        } else {
            $item->describe($title, $at, $length, $place, null, null, null, false, false, null);
        }

        self::em()->persist($item);
        self::em()->flush();

        return $item;
    }

    private function ran(ScheduleItem $item, DateTimeImmutable $from, ?DateTimeImmutable $to, bool $skipped = false): void
    {
        $item->setStartedAt($from);
        $item->setEndedAt($to);
        $item->setSkipped($skipped);
        self::em()->flush();
    }

    private function conclude(): void
    {
        $event = self::em()->find(Event::class, $this->source) ?? self::fail('no event');
        $event->end($event->getEndsAt());
        self::em()->flush();
        self::mockTime(new DateTimeImmutable('2027-03-08T10:00:00Z'));
    }

    /** @return array{typed: bool, groups: list<array{kind: string, sources: list<array<string, mixed>>}>} */
    private function sources(): array
    {
        $list = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(200, $this->statusCode(), Json\encode($list));

        return Type\shape(['typed' => Type\bool(), 'groups' => Type\vec(Type\shape(['kind' => Type\string(), 'sources' => Type\vec(Type\dict(Type\string(), Type\mixed()))]))])->coerce($list);
    }

    /** @return list<array{string, list<mixed>}> */
    private function names(): array
    {
        return Vec\map($this->sources()['groups'], static fn (array $group): array => [$group['kind'], Vec\map($group['sources'], static fn (array $source): mixed => $source['name'])]);
    }

    /** @return array{finished: bool, seal: string, items: list<array<string, mixed>>, ...} */
    private function preview(): array
    {
        return Type\shape(['finished' => Type\bool(), 'seal' => Type\string(), 'items' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce($this->as($this->owner, 'GET', $this->path($this->source)));
    }

    /** @return array<string, bool> */
    private function every(): array
    {
        $chosen = [];

        foreach ($this->preview()['items'] as $one) {
            $chosen[Type\string()->coerce($one['id'])] = false;
        }

        return $chosen;
    }

    /**
     * @param array{seal: string, ...} $preview
     * @param array<string, bool>      $chosen  whether each takes the length it ran
     *
     * @return array<string, mixed>
     */
    private function start(array $preview, array $chosen): array
    {
        $items = [];

        foreach ($chosen as $id => $asItRan) {
            $items[] = ['id' => $id, 'asItRan' => $asItRan];
        }

        return $this->as($this->owner, 'POST', $this->path($this->source) . '/start', ['seal' => $preview['seal'], 'items' => $items]);
    }

    /** @return list<array<string, mixed>> */
    private function schedule(?string $eventId = null): array
    {
        $answer = $this->as($this->owner, 'GET', '/api/events/' . ($eventId ?? $this->into) . '/schedule');

        return Type\shape(['items' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce($answer['schedule'] ?? null)['items'];
    }

    private function path(?string $source = null): string
    {
        return '/api/events/' . $this->into . '/schedule/sources' . (null === $source ? '' : '/' . $source);
    }

    private function newEvent(string $name, string $startsAt, string $endsAt, string $type = 'wedding', string $zone = 'Africa/Lagos', ?Organisation $organisation = null, ?User $by = null): string
    {
        $body = $this->as($by ?? $this->owner, 'POST', '/api/orgs/' . ($organisation ?? $this->organisation)->getId()->toRfc4122() . '/events', [
            'name' => $name,
            'type' => $type,
            'startsAt' => $startsAt,
            'endsAt' => $endsAt,
            'timeZone' => $zone,
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, string $name, EventRole $on, string $eventId): User
    {
        $user = $this->account($address, $name);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => SeededRole::Member]) ?? self::fail('no role');
        self::em()->persist(new Membership($organisation, $user, $role, MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        self::onEvent($user, $eventId, $on);

        return $user;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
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
