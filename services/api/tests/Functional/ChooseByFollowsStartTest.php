<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Event\EventEditor;
use App\Domain\Menu\MenuEditor;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\User;
use App\Http\EntityTag;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** A start moved onto or before a course's choose-by date moves that date to the day before the start, as Reply by moves (sc-165832). */
final class ChooseByFollowsStartTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private string $eventId;

    private MenuCourse $starter;

    private MenuCourse $main;

    private MenuDish $soup;

    private MenuDish $jollof;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-10-03T09:00:00+00:00'));
        $this->owner = $this->account('owner@ire.events');
        $organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->as('POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', ['name' => "Amara & Tobi's wedding", 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->eventId = Type\shape(['id' => Type\string()], true)->coerce($this->last()['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $this->eventId]);
        $this->as('POST', '/api/events/' . $this->eventId . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $event = self::em()->find(Event::class, Uuid::fromString($this->eventId)) ?? self::fail('no event');
        $this->starter = new MenuCourse($event, 'Starter', null, 0);
        $this->soup = new MenuDish($this->starter, null, 'Pepper soup', null, [], [], 0);
        $suya = new MenuDish($this->starter, null, 'Beef suya skewers', null, [], [], 1);
        $this->main = new MenuCourse($event, 'Main', null, 1);
        $this->jollof = new MenuDish($this->main, null, 'Jollof rice', null, [], [], 0);
        $stew = new MenuDish($this->main, null, 'Rice and stew', null, [], [], 1);

        foreach ([$this->starter, $this->soup, $suya, $this->main, $this->jollof, $stew] as $row) {
            self::em()->persist($row);
        }

        $this->starter->giveByDefault($this->soup, null, [], new DateTimeImmutable('2030-11-01'));
        $this->main->giveByDefault($this->jollof, null, [], new DateTimeImmutable('2030-11-10'));
        self::em()->flush();
    }

    #[Test]
    #[DataProvider('earlierStarts')]
    public function aStartMovedOntoOrBeforeAChooseByDateMovesItToTheDayBeforeAndLeavesAnEarlierOne(string $startsAt, string $endsAt, string $dayBefore): void
    {
        $this->patch(['startsAt' => $startsAt, 'endsAt' => $endsAt]);

        self::assertSame(['dish' => $this->id($this->jollof), 'variant' => null, 'options' => [], 'chooseBy' => $dayBefore], $this->courseOf($this->menu(), $this->main)['default']);
        self::assertSame(['at' => $dayBefore . 'T23:59:59+01:00', 'source' => 'chooseBy', 'closed' => false], $this->courseOf($this->menu(), $this->main)['picksClose']);
        self::assertSame(['dish' => $this->id($this->soup), 'variant' => null, 'options' => [], 'chooseBy' => '2030-11-01'], $this->courseOf($this->menu(), $this->starter)['default']);
        self::assertSame([[
            'subject' => $this->id($this->main),
            'actor' => $this->owner->getId()->toRfc4122(),
            'changes' => ['chooseBy' => ['2030-11-10', $dayBefore]],
        ]], $this->courseChanges());
    }

    /** @return iterable<string, array{string, string, string}> */
    public static function earlierStarts(): iterable
    {
        yield 'onto the date' => ['2030-11-10T16:00', '2030-11-11T02:00', '2030-11-09'];
        yield 'before the date' => ['2030-11-06T16:00', '2030-11-07T02:00', '2030-11-05'];
    }

    #[Test]
    public function aStartMovedLaterMovesNoDate(): void
    {
        $this->patch(['startsAt' => '2030-11-20T16:00', 'endsAt' => '2030-11-21T02:00']);

        self::assertSame('2030-11-10', Type\shape(['chooseBy' => Type\string()], true)->coerce($this->courseOf($this->menu(), $this->main)['default'])['chooseBy']);
        self::assertSame('2030-11-01', Type\shape(['chooseBy' => Type\string()], true)->coerce($this->courseOf($this->menu(), $this->starter)['default'])['chooseBy']);
        self::assertSame([], $this->courseChanges());
    }

    #[Test]
    public function aChooseByDateWhosePicksHaveClosedIsNeverMoved(): void
    {
        self::service(Connection::class)->executeStatement('UPDATE menu_courses SET choose_by = :day WHERE id = :id', ['day' => '2026-10-05', 'id' => $this->id($this->main)]);
        self::mockTime(new DateTimeImmutable('2026-10-06T09:00:00+00:00'));

        $this->patch(['startsAt' => '2026-10-05T18:00', 'endsAt' => '2026-10-06T23:00']);

        self::assertSame('2026-10-05', Type\shape(['chooseBy' => Type\string()], true)->coerce($this->courseOf($this->menu(), $this->main)['default'])['chooseBy']);
        self::assertSame('2026-10-04', Type\shape(['chooseBy' => Type\string()], true)->coerce($this->courseOf($this->menu(), $this->starter)['default'])['chooseBy'], 'an open date still moves');
        self::assertSame([$this->id($this->starter)], Vec\map($this->courseChanges(), static fn (array $one): string => $one['subject']));
    }

    #[Test]
    public function whetherThePicksHaveClosedIsReadInTheZoneTheyClosedInWhenTheSameSaveChangesTheZone(): void
    {
        self::service(Connection::class)->executeStatement('UPDATE menu_courses SET choose_by = :day WHERE id = :id', ['day' => '2026-10-05', 'id' => $this->id($this->main)]);
        self::mockTime(new DateTimeImmutable('2026-10-05T23:30:00+00:00'));

        $this->patch(['startsAt' => '2026-10-05T20:00', 'endsAt' => '2026-10-06T02:00', 'timeZone' => 'America/New_York']);

        self::assertSame('2026-10-05', Type\shape(['chooseBy' => Type\string()], true)->coerce($this->courseOf($this->menu(), $this->main)['default'])['chooseBy']);
        self::assertSame([$this->id($this->starter)], Vec\map($this->courseChanges(), static fn (array $one): string => $one['subject']));
    }

    #[Test]
    public function aDayBeforeTheNewStartAlreadyPassedClosesThePicksAndGivesTheDefaultAtOnce(): void
    {
        $this->coming('Bisi Adewale');
        $bisi = Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT id FROM guests WHERE full_name = :name', ['name' => 'Bisi Adewale']));
        self::assertSame([], $this->picks()['given']);

        $this->patch(['startsAt' => '2026-10-03T20:00', 'endsAt' => '2026-10-04T02:00']);

        self::assertSame(['at' => '2026-10-02T23:59:59+01:00', 'source' => 'chooseBy', 'closed' => true], $this->courseOf($this->menu(), $this->main)['picksClose']);
        $given = Type\vec(Type\shape(['people' => Type\vec(Type\shape(['id' => Type\string(), 'courses' => Type\vec(Type\shape(['course' => Type\string(), 'dish' => Type\string()], true))], true))], true))->coerce($this->picks()['given']);
        self::assertSame([[$bisi, [[$this->id($this->starter), $this->id($this->soup)], [$this->id($this->main), $this->id($this->jollof)]]]], Vec\map(
            Vec\flat_map($given, static fn (array $party): array => $party['people']),
            static fn (array $person): array => [$person['id'], Vec\map($person['courses'], static fn (array $course): array => [$course['course'], $course['dish']])],
        ));
    }

    #[Test]
    public function theMoveFollowsTheSaveThatMovedTheStartWhateverTheSaverMayDoOnTheMenu(): void
    {
        $stranger = $this->account('kemi@ire.events');
        $event = self::em()->find(Event::class, Uuid::fromString($this->eventId)) ?? self::fail('no event');

        self::service(EventEditor::class)->edit($event, EntityTag::of($event->getVersion()), $stranger, ['startsAt' => '2030-11-10T16:00', 'endsAt' => '2030-11-11T02:00']);

        self::assertSame([[
            'subject' => $this->id($this->main),
            'actor' => $stranger->getId()->toRfc4122(),
            'changes' => ['chooseBy' => ['2030-11-10', '2030-11-09']],
        ]], $this->courseChanges());
    }

    #[Test]
    public function aRefusedSaveMovesNothing(): void
    {
        $this->as('GET', '/api/events/' . $this->eventId);
        $this->as('PATCH', '/api/events/' . $this->eventId, ['startsAt' => '2030-11-10T16:00', 'endsAt' => '2030-11-11T02:00', 'currency' => 'nope'], (string) $this->client->getResponse()->headers->get('ETag'));
        self::assertSame(422, $this->statusCode(), Json\encode($this->last()));

        self::assertSame('2030-11-10', Type\shape(['chooseBy' => Type\string()], true)->coerce($this->courseOf($this->menu(), $this->main)['default'])['chooseBy']);
        self::assertSame([], $this->courseChanges());
    }

    /** @return list<array{subject: string, actor: string, changes: mixed}> */
    private function courseChanges(): array
    {
        $rows = self::service(Connection::class)->fetchAllAssociative('SELECT subject_id, actor_id, changes::text AS changes FROM audit_entries WHERE action = :action ORDER BY occurred_at, id', ['action' => MenuEditor::COURSE_CHANGED]);

        return Vec\map($rows, static fn (array $row): array => [
            'subject' => Type\string()->coerce($row['subject_id']),
            'actor' => Type\string()->coerce($row['actor_id']),
            'changes' => Json\decode(Type\string()->coerce($row['changes'])),
        ]);
    }

    private function coming(string $name): void
    {
        $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $guestId = Type\shape(['id' => Type\string()], true)->coerce($this->last()['guest'] ?? null)['id'];
        $this->as('GET', '/api/events/' . $this->eventId . '/guests/' . $guestId . '/link');
        $token = Str\after(Type\string()->coerce($this->last()['url'] ?? null), '/i/') ?? self::fail('no token');
        $this->anonymous('/api/guest-links/reply', ['token' => $token, 'answer' => 'coming', 'needs' => ['allergies' => []], 'companions' => []]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @param array<string, mixed> $body */
    private function anonymous(string $path, #[SensitiveParameter] array $body): void
    {
        $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode($body));
    }

    /** @param array<string, mixed> $fields */
    private function patch(array $fields): void
    {
        $this->as('GET', '/api/events/' . $this->eventId);
        $this->as('PATCH', '/api/events/' . $this->eventId, $fields, (string) $this->client->getResponse()->headers->get('ETag'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @return array<string, mixed> */
    private function menu(): array
    {
        $this->as('GET', '/api/events/' . $this->eventId . '/menu');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function picks(): array
    {
        $this->as('GET', '/api/events/' . $this->eventId . '/menu/picks');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return Type\dict(Type\string(), Type\mixed())->coerce($this->last()['picks'] ?? null);
    }

    /** @return array<string, mixed> */
    private function courseOf(mixed $menu, MenuCourse $course): array
    {
        $courses = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce(Type\mixed_dict()->coerce($menu['menu'] ?? null)['courses'] ?? null);

        return Iter\search($courses, fn (array $one): bool => $this->id($course) === ($one['id'] ?? null)) ?? self::fail('no course');
    }

    private function id(MenuCourse|MenuDish $row): string
    {
        return $row->getId()->toRfc4122();
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    /** @param array<string, mixed>|null $body */
    private function as(string $method, string $path, ?array $body = null, ?string $ifMatch = null): void
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            ...null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch],
        ], content: null === $body ? null : Json\encode($body));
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
