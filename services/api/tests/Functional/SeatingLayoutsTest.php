<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\SeatingLayout;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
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

/** An organisation's saved rooms, and an empty plan started from one (sc-4718). */
final class SeatingLayoutsTest extends ApiTestCase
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
    }

    #[Test]
    public function aSavedLayoutHoldsThePlansRoomAndItsCounts(): void
    {
        $this->furnished($this->eventId);

        $layout = $this->save('Garden room, Hotel Lumière');

        self::assertSame(201, $this->statusCode());
        self::assertSame('Garden room, Hotel Lumière', $layout['name']);
        self::assertSame(1, $layout['tables'], 'tables only');
        self::assertSame(8 - 1 + 6, $layout['seats'], 'usable seats at the table and in the row; the single seat is unusable');
        $room = Type\dict(Type\string(), Type\mixed())->coerce($layout['room']);
        self::assertSame('Garden room', $room['roomName']);
        self::assertSame([['name' => 'Terrace', 'colour' => 'teal']], $room['sections']);

        $listed = $this->as($this->owner, 'GET', $this->layouts());
        self::assertSame(200, $this->statusCode());
        self::assertSame(50, $listed['limit']);
        self::assertSame([$layout], $listed['layouts']);
    }

    #[Test]
    public function aLayoutOfRowsAloneCountsNoTables(): void
    {
        $this->start($this->eventId);
        $this->as($this->owner, 'POST', $this->plan($this->eventId) . '/rows');

        $layout = $this->save('Ceremony lawn');

        self::assertSame(0, $layout['tables']);
        self::assertSame(Type\int()->coerce($layout['seats']), $this->rowSeats($this->eventId));
    }

    #[Test]
    public function theLayoutKeepsNothingOfTheGuestsTheirNotesTheProposalOrTheSharing(): void
    {
        $ids = $this->furnished($this->eventId);
        $ada = $this->guest($this->eventId, 'Ada Obiora-Lumière');
        $bola = $this->guest($this->eventId, 'Bola Tinubu-Ashby');
        $this->as($this->owner, 'POST', $this->plan($this->eventId) . '/guests/seat', ['guestId' => $ada, 'kind' => 'table', 'placeId' => $ids['table'], 'seat' => 2]);
        self::assertSame(200, $this->statusCode());
        $this->as($this->owner, 'POST', $this->plan($this->eventId) . '/notes', ['guestId' => $ada, 'otherGuestId' => $bola, 'kind' => 'together', 'replace' => true]);
        $this->as($this->owner, 'PATCH', $this->plan($this->eventId) . '/sharing', ['shared' => true]);
        $this->as($this->owner, 'POST', $this->plan($this->eventId) . '/auto-seat');

        $id = Type\string()->coerce($this->save('Garden room')['id']);
        $stored = self::em()->getConnection()->fetchOne('SELECT room FROM seating_layouts WHERE id = ?', [$id]);
        $room = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode(Type\string()->coerce($stored)));

        self::assertSame(['features', 'lengthCm', 'roomName', 'rows', 'sections', 'singleSeats', 'tables', 'widthCm'], Vec\sort(Vec\keys($room)));
        self::assertSame(['endSeats', 'lengthCm', 'name', 'rotation', 'seats', 'section', 'shape', 'unusableSeats', 'wheelchairSpaces', 'widthCm', 'xCm', 'yCm'], Vec\sort(Vec\keys(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($room['tables'])[0])));
        $written = Type\string()->coerce($stored);
        foreach ([$ada, $bola, 'Ada', 'Bola', 'Obiora', 'Tinubu', 'guest', 'seated', 'note', 'proposal', 'shar', $ids['table'], $this->eventId] as $private) {
            self::assertFalse(Str\contains_ci($written, $private), $private . ' is in the layout');
        }
    }

    #[Test]
    public function anEmptyPlanStartedFromALayoutIsAnExactCopyWithNobodySeated(): void
    {
        $ids = $this->furnished($this->eventId);
        $this->as($this->owner, 'POST', $this->plan($this->eventId) . '/guests/seat', ['guestId' => $this->guest($this->eventId, 'Ada Obi'), 'kind' => 'table', 'placeId' => $ids['table'], 'seat' => 2]);
        $layout = $this->save('Garden room');
        $other = $this->newEvent($this->owner, $this->organisation);

        $seating = $this->as($this->owner, 'POST', $this->plan($other) . '/from-layout', ['layoutId' => $layout['id']]);

        self::assertSame(201, $this->statusCode());
        self::assertSame('"1"', $this->client->getResponse()->headers->get('ETag'));
        $copy = $this->planOf($seating);
        self::assertSame($this->roomOf($this->planOf($this->as($this->owner, 'GET', $this->plan($this->eventId)))), $this->roomOf($copy));
        self::assertSame(0, Type\dict(Type\string(), Type\int())->coerce($copy['counts'])['seatedGuests']);
        self::assertSame($this->roomOf($copy), $this->roomOf($this->planOf($this->as($this->owner, 'GET', $this->plan($other)))), 'saved as the event’s plan');
    }

    #[Test]
    public function aPlanAndItsLayoutChangeApart(): void
    {
        $this->furnished($this->eventId);
        $layout = $this->save('Garden room');
        $saved = $layout['room'];

        $this->as($this->owner, 'PATCH', $this->plan($this->eventId), ['roomName' => 'Ballroom', 'widthCm' => 3000], '"' . $this->version($this->eventId) . '"');
        self::assertSame(200, $this->statusCode());
        self::assertSame($saved, $this->listed()[0]['room'], 'changing the plan leaves the layout');

        $other = $this->newEvent($this->owner, $this->organisation);
        $this->as($this->owner, 'POST', $this->plan($other) . '/from-layout', ['layoutId' => $layout['id']]);
        $made = $this->roomOf($this->planOf($this->as($this->owner, 'GET', $this->plan($other))));

        $this->as($this->owner, 'PATCH', $this->layout(Type\string()->coerce($layout['id'])), ['name' => 'Garden room, renamed']);
        self::assertSame(200, $this->statusCode());
        self::assertSame($made, $this->roomOf($this->planOf($this->as($this->owner, 'GET', $this->plan($other)))), 'renaming the layout leaves the plan');

        $this->as($this->owner, 'DELETE', $this->layout(Type\string()->coerce($layout['id'])));
        self::assertSame(204, $this->statusCode());
        self::assertSame([], $this->listed());
        self::assertSame($made, $this->roomOf($this->planOf($this->as($this->owner, 'GET', $this->plan($other)))), 'deleting the layout leaves the plan');
    }

    #[Test]
    public function aLayoutOnlyStartsAnEventWithNoPlan(): void
    {
        $this->furnished($this->eventId);
        $layout = $this->save('Garden room');
        $other = $this->newEvent($this->owner, $this->organisation);
        $this->start($other);

        $this->as($this->owner, 'POST', $this->plan($other) . '/from-layout', ['layoutId' => $layout['id']]);

        self::assertSame(409, $this->statusCode());
        self::assertSame('https://soirely.com/errors/seating_plan_exists', $this->last()['type'] ?? null);
        self::assertSame('This event has a plan now, so a layout can only start an empty one. To start again, delete the plan in Room settings.', $this->last()['detail'] ?? null);
        self::assertSame('Hall', $this->planOf($this->as($this->owner, 'GET', $this->plan($other)))['roomName']);
    }

    /** @return iterable<string, array{string, string}> */
    public static function refusedNames(): iterable
    {
        yield 'blank' => ['   ', 'Enter a name for the layout.'];
        yield 'over 80' => [Str\repeat('a', 81), 'Use 80 characters or fewer.'];
        yield 'over 80 in marked letters' => [Str\repeat("e\u{0323}\u{0300}", 81), 'Use 80 characters or fewer.'];
        yield 'taken, but for case, accents and spaces' => ['garden room,  hotel lumiere', 'Your organisation already has a layout called Garden Room, Hotel Lumière.'];
    }

    #[Test]
    #[DataProvider('refusedNames')]
    public function aNameIsRefusedBesideItsFieldOnSaveAndRename(string $name, string $message): void
    {
        $this->furnished($this->eventId);
        $kept = $this->save('Garden Room, Hotel Lumière');
        $other = $this->save('Main hall');

        $this->as($this->owner, 'POST', $this->saves($this->eventId), ['name' => $name]);
        self::assertSame(422, $this->statusCode());
        self::assertSame($message, $this->violation('name'));

        $this->as($this->owner, 'PATCH', $this->layout(Type\string()->coerce($other['id'])), ['name' => $name]);
        self::assertSame(422, $this->statusCode());
        self::assertSame($message, $this->violation('name'));
        self::assertSame(['Garden Room, Hotel Lumière', 'Main hall'], Vec\map($this->listed(), static fn (array $one): mixed => $one['name']));
        self::assertSame($kept['name'], $this->listed()[0]['name']);
    }

    #[Test]
    public function eightyLettersAndALayoutsOwnNameAreAllowed(): void
    {
        $this->furnished($this->eventId);
        $layout = $this->save(Str\repeat("\u{1EB9}", 80));
        self::assertSame(201, $this->statusCode());

        $this->as($this->owner, 'PATCH', $this->layout(Type\string()->coerce($layout['id'])), ['name' => '  ' . Str\uppercase(Str\repeat("\u{1EB9}", 80)) . ' ']);

        self::assertSame(200, $this->statusCode());
        self::assertSame(Str\uppercase(Str\repeat("\u{1EB9}", 80)), $this->listed()[0]['name']);
    }

    #[Test]
    public function theFiftyFirstLayoutIsRefused(): void
    {
        $this->furnished($this->eventId);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        foreach (Vec\range(1, 50) as $n) {
            self::em()->persist(new SeatingLayout($organisation, 'Room ' . $n, 'room ' . $n, ['roomName' => null, 'widthCm' => 1000, 'lengthCm' => 1000, 'sections' => [], 'tables' => [], 'rows' => [], 'singleSeats' => [], 'features' => []], 0, 0, null));
        }
        self::em()->flush();

        $this->as($this->owner, 'POST', $this->saves($this->eventId), ['name' => 'Garden room']);

        self::assertSame(409, $this->statusCode());
        self::assertSame('https://soirely.com/errors/seating_layout_limit', $this->last()['type'] ?? null);
        self::assertSame('Your organisation has 50 layouts. Delete one to save another.', $this->last()['detail'] ?? null);
        self::assertCount(50, $this->listed());
    }

    #[Test]
    public function anEventWithNoPlanHasNoRoomToSave(): void
    {
        $this->as($this->owner, 'POST', $this->saves($this->eventId), ['name' => 'Garden room']);

        self::assertSame(404, $this->statusCode());
        self::assertSame([], $this->listed());
    }

    #[Test]
    public function withoutSeatingManageEveryLayoutRouteIsRefused(): void
    {
        $this->furnished($this->eventId);
        $layout = Type\string()->coerce($this->save('Garden room')['id']);
        $other = $this->newEvent($this->owner, $this->organisation);
        $viewer = $this->member('ada@ire.events', SeededRole::Member, EventRole::CanView);
        self::onEvent($viewer, $other, EventRole::CanView);

        foreach ([
            ['GET', $this->layouts(), null],
            ['POST', $this->saves($this->eventId), ['name' => 'Ballroom']],
            ['POST', $this->plan($other) . '/from-layout', ['layoutId' => $layout]],
            ['PATCH', $this->layout($layout), ['name' => 'Ballroom']],
            ['DELETE', $this->layout($layout), null],
        ] as [$method, $path, $body]) {
            $this->as($viewer, $method, $path, $body);
            self::assertSame(403, $this->statusCode(), $method . ' ' . $path);
        }

        self::assertSame(['Garden room'], Vec\map($this->listed(), static fn (array $one): mixed => $one['name']));
        self::assertNull($this->as($this->owner, 'GET', $this->plan($other))['seating']['plan'] ?? null);
    }

    #[Test]
    public function anEditorOnOneEventManagesTheOrganisationsLayouts(): void
    {
        $this->furnished($this->eventId);
        $editor = $this->member('tunde@ire.events', SeededRole::Member, EventRole::CanEdit);

        $this->as($editor, 'POST', $this->saves($this->eventId), ['name' => 'Garden room']);
        self::assertSame(201, $this->statusCode());
        $this->as($editor, 'GET', $this->layouts());
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function fromOutsideNoLayoutIsReachedEvenOnAnEventTheyEdit(): void
    {
        $this->furnished($this->eventId);
        $layout = Type\string()->coerce($this->save('Garden room')['id']);
        $other = $this->newEvent($this->owner, $this->organisation);
        $caterer = $this->account('bisi@lagoslights.example');

        foreach ([$this->eventId, $other] as $event) {
            $this->as($this->owner, 'POST', '/api/events/' . $event . '/people', ['address' => 'bisi@lagoslights.example', 'role' => 'can_edit']);
            self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        }

        foreach ([
            ['GET', $this->layouts(), null],
            ['POST', $this->saves($this->eventId), ['name' => 'Ballroom']],
            ['POST', $this->plan($other) . '/from-layout', ['layoutId' => $layout]],
            ['PATCH', $this->layout($layout), ['name' => 'Ballroom']],
            ['DELETE', $this->layout($layout), null],
        ] as [$method, $path, $body]) {
            $refusal = $this->as($caterer, $method, $path, $body);
            self::assertSame(403, $this->statusCode(), $method . ' ' . $path);
            self::assertSame(ErrorCode::PermissionRequired->type(), $refusal['type'] ?? null, $method . ' ' . $path);
        }

        self::assertSame(['Garden room'], Vec\map($this->listed(), static fn (array $one): mixed => $one['name']));
        self::assertNull($this->as($this->owner, 'GET', $this->plan($other))['seating']['plan'] ?? null);
    }

    #[Test]
    public function anotherOrganisationsLayoutIsNotFound(): void
    {
        $stranger = $this->account('stranger@else.where');
        $elsewhere = self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $theirEvent = $this->newEvent($stranger, $elsewhere);
        $this->start($theirEvent, $stranger);
        $theirs = Type\string()->coerce(Type\dict(Type\string(), Type\mixed())->coerce($this->as($stranger, 'POST', $this->saves($theirEvent), ['name' => 'Their room'])['layout'] ?? null)['id']);
        self::assertSame(201, $this->statusCode());

        foreach ([
            ['POST', $this->plan($this->eventId) . '/from-layout', ['layoutId' => $theirs]],
            ['POST', $this->plan($this->eventId) . '/from-layout', ['layoutId' => 'not-an-id']],
            ['PATCH', $this->layout($theirs), ['name' => 'Mine now']],
            ['DELETE', $this->layout($theirs), null],
        ] as [$method, $path, $body]) {
            $this->as($this->owner, $method, $path, $body);
            self::assertSame(404, $this->statusCode(), $method . ' ' . $path);
        }

        self::assertSame('Their room', Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($stranger, 'GET', '/api/orgs/' . $elsewhere->getId()->toRfc4122() . '/seating-layouts')['layouts'] ?? null)[0]['name']);
    }

    /** @return array{table: string} a room named Garden room with a section, a table, a row, a single seat and a stage */
    private function furnished(string $eventId): array
    {
        $this->start($eventId, null, 'Garden room');
        $plan = $this->plan($eventId);
        $this->as($this->owner, 'POST', $plan . '/sections', ['name' => 'Terrace', 'colour' => 'teal']);
        $section = Type\string()->coerce(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planOf($this->last())['sections'])[0]['id']);

        $table = Type\string()->coerce($this->as($this->owner, 'POST', $plan . '/tables', ['shape' => 'rectangular'])['tableId'] ?? null);
        $this->as($this->owner, 'PATCH', $plan . '/tables/' . $table, ['name' => 'Top table', 'sectionId' => $section, 'seats' => 8, 'rotation' => 45, 'unusableSeats' => [8], 'wheelchairSpaces' => [3]], '"' . $this->itemVersion('tables', $table) . '"');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $row = Type\string()->coerce($this->as($this->owner, 'POST', $plan . '/rows')['rowId'] ?? null);
        $this->as($this->owner, 'PATCH', $plan . '/rows/' . $row, ['seats' => 6, 'sectionId' => $section], '"' . $this->itemVersion('rows', $row) . '"');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $seat = Type\string()->coerce($this->as($this->owner, 'POST', $plan . '/seats')['seatId'] ?? null);
        $this->as($this->owner, 'PATCH', $plan . '/seats/' . $seat, ['unusable' => true], '"' . $this->itemVersion('singleSeats', $seat) . '"');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->as($this->owner, 'POST', $plan . '/features', ['kind' => 'stage', 'name' => 'Band stage']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return ['table' => $table];
    }

    private function itemVersion(string $kind, string $id): int
    {
        foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planOf($this->last())[$kind]) as $item) {
            if ($item['id'] === $id) {
                return Type\int()->coerce($item['version']);
            }
        }

        self::fail('no ' . $kind . ' ' . $id);
    }

    private function rowSeats(string $eventId): int
    {
        return Type\int()->coerce(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planOf($this->as($this->owner, 'GET', $this->plan($eventId)))['rows'])[0]['seats']);
    }

    private function version(string $eventId): int
    {
        return Type\int()->coerce($this->planOf($this->as($this->owner, 'GET', $this->plan($eventId)))['version']);
    }

    /**
     * @param array<string, mixed> $plan
     *
     * @return array<string, mixed> the plan with its ids, versions, authors and guests left out, and each item's section by name
     */
    private function roomOf(array $plan): array
    {
        $sections = Dict\pull(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($plan['sections']), static fn (array $one): mixed => $one['name'], static fn (array $one): string => Type\string()->coerce($one['id']));
        $bare = static fn (mixed $items): array => Vec\map(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($items),
            static fn (array $item): array => [
                ...Dict\filter_keys($item, static fn (string $key): bool => !Iter\contains(['id', 'version', 'changedBy', 'seated', 'sectionId'], $key)),
                'section' => null === ($item['sectionId'] ?? null) ? null : $sections[Type\string()->coerce($item['sectionId'])] ?? null,
            ],
        );

        return [
            'roomName' => $plan['roomName'],
            'widthCm' => $plan['widthCm'],
            'lengthCm' => $plan['lengthCm'],
            'sections' => Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($plan['sections']), static fn (array $one): array => [$one['name'], $one['colour']]),
            'tables' => $bare($plan['tables']),
            'rows' => $bare($plan['rows']),
            'singleSeats' => $bare($plan['singleSeats']),
            'features' => $bare($plan['features']),
        ];
    }

    /** @return array<string, mixed> */
    private function save(string $name): array
    {
        $body = $this->as($this->owner, 'POST', $this->saves($this->eventId), ['name' => $name]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\dict(Type\string(), Type\mixed())->coerce($body['layout'] ?? null);
    }

    /** @return list<array<string, mixed>> */
    private function listed(): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->layouts())['layouts'] ?? null);
    }

    private function start(string $eventId, ?User $by = null, string $roomName = 'Hall'): void
    {
        $this->as($by ?? $this->owner, 'POST', $this->plan($eventId), ['roomName' => $roomName, 'widthCm' => 2400, 'lengthCm' => 1800]);
        self::assertSame(201, $this->statusCode());
    }

    private function guest(string $eventId, string $name): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $eventId . '/guests', ['fullName' => $name, 'companions' => []]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['guest' => Type\shape(['id' => Type\string()], true)], true)->coerce($body)['guest']['id'];
    }

    private function newEvent(User $by, Organisation $organisation): string
    {
        $body = $this->as($by, 'POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2030-11-14T16:00',
            'endsAt' => '2030-11-15T02:00',
        ]);
        self::assertSame(201, $this->statusCode());

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function plan(string $eventId): string
    {
        return '/api/events/' . $eventId . '/seating-plan';
    }

    private function saves(string $eventId): string
    {
        return '/api/events/' . $eventId . '/seating-layouts';
    }

    private function layouts(): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/seating-layouts';
    }

    private function layout(string $id): string
    {
        return $this->layouts() . '/' . $id;
    }

    /** @return array<string, mixed> */
    private function planOf(mixed $body): array
    {
        $seating = Type\dict(Type\string(), Type\mixed())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($body)['seating'] ?? null);

        return Type\dict(Type\string(), Type\mixed())->coerce($seating['plan'] ?? null);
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

    private function member(string $address, SeededRole $seeded, EventRole $on): User
    {
        $user = $this->account($address);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => $seeded]);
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
