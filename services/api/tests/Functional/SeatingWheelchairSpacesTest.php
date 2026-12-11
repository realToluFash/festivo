<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\User;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

final class SeatingWheelchairSpacesTest extends ApiTestCase
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $body = $this->as('POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2026-11-14T16:00',
            'endsAt' => '2026-11-15T02:00',
        ]);
        $this->eventId = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        $this->as('POST', $this->plan(), ['roomName' => 'Main hall', 'widthCm' => 2400, 'lengthCm' => 1800]);
        self::assertSame(201, $this->statusCode());
    }

    #[Test]
    public function aTablesChairsAreSetAsWheelchairSpacesAndClearedAgain(): void
    {
        $table = $this->addTable('round');
        self::assertSame([], $table['wheelchairSpaces']);

        $table = $this->change($table, ['wheelchairSpaces' => [7, 2]]);
        self::assertSame([2, 7], $table['wheelchairSpaces']);

        self::assertSame([], $this->change($table, ['wheelchairSpaces' => []])['wheelchairSpaces']);
    }

    /** @return iterable<string, array{string, array<string, mixed>, string, array<string, string>}> */
    public static function refused(): iterable
    {
        yield 'no seat 0' => ['round', ['wheelchairSpaces' => [0]], 'validation.seating_table_no_such_seat', ['{max}' => '10']];
        yield 'past the seats' => ['round', ['wheelchairSpaces' => [11]], 'validation.seating_table_no_such_seat', ['{max}' => '10']];
        yield 'past fewer seats sent with it' => ['round', ['seats' => 6, 'wheelchairSpaces' => [7]], 'validation.seating_table_no_such_seat', ['{max}' => '6']];
        yield 'the same seat twice' => ['rectangular', ['wheelchairSpaces' => [2, 2]], 'validation.seating_table_no_such_seat', ['{max}' => '6']];
        yield 'an unusable chair' => ['round', ['unusableSeats' => [4], 'wheelchairSpaces' => [4]], 'validation.seating_wheelchair_space_unusable', []];
        yield 'a cocktail table' => ['cocktail', ['wheelchairSpaces' => [1]], 'validation.seating_wheelchair_space_cocktail', []];
    }

    /**
     * @param array<string, mixed>  $fields
     * @param array<string, string> $parameters
     */
    #[Test]
    #[DataProvider('refused')]
    public function aSpaceOnNoSuchChairAnUnusableOneOrACocktailTableIsRefusedBesideIt(string $shape, array $fields, string $key, array $parameters): void
    {
        $table = $this->addTable($shape);

        $this->as('PATCH', $this->tables() . '/' . $table['id'], $fields, '"1"');

        self::assertSame(422, $this->statusCode());
        self::assertSame(self::service(TranslatorInterface::class)->trans($key, $parameters, null, 'en'), $this->violation('wheelchairSpaces'));
        self::assertSame($table, $this->tablesNow()[0]);
    }

    #[Test]
    public function aChairSomebodySitsInCannotBecomeASpaceOrStopBeingOne(): void
    {
        $table = $this->change($this->addTable('round'), ['wheelchairSpaces' => [5]]);
        $this->seat($this->guest('Ada Obi'), $table['id'], 3);
        $this->seat($this->guest('Bola Ade'), $table['id'], 5);
        $table = $this->tablesNow()[0];

        foreach ([[3, 5], []] as $spaces) {
            $this->as('PATCH', $this->tables() . '/' . $table['id'], ['wheelchairSpaces' => $spaces], '"' . $table['version'] . '"');
            self::assertSame(409, $this->statusCode(), Json\encode($spaces));
            self::assertSame('https://soirely.com/errors/seating_guests_seated', $this->last()['type'] ?? null);
            self::assertSame('wheelchairSpaces', $this->last()['field'] ?? null);
        }

        self::assertSame(self::service(TranslatorInterface::class)->trans('seating.seat_in_use', ['{name}' => 'Bola Ade'], null, 'en'), $this->last()['detail'] ?? null);
        self::assertSame([5], $this->tablesNow()[0]['wheelchairSpaces']);
        self::assertSame([5, 8], $this->change($table, ['wheelchairSpaces' => [5, 8]])['wheelchairSpaces'], 'an empty chair beside them is free to change');
    }

    #[Test]
    public function aGuestSitsInASpaceAsInAnyChairAndTheCountsDoNotMove(): void
    {
        $table = $this->addTable('round');
        $counts = $this->planNow()['counts'];
        $table = $this->change($table, ['wheelchairSpaces' => [1, 2]]);
        self::assertSame($counts, $this->planNow()['counts']);

        $this->seat($this->guest('Ada Obi'), $table['id'], 1);

        self::assertSame(1, $this->planNow()['counts']['seatedGuests']);
        self::assertSame([['seat' => 1]], Vec\map(Type\vec(Type\shape(['seat' => Type\int()], true))->coerce($this->tablesNow()[0]['seated']), static fn (array $one): array => ['seat' => $one['seat']]));
    }

    #[Test]
    public function fewerSeatsMarkingAChairUnusableOrACocktailShapeDropTheSpacesTheyTakeAway(): void
    {
        $table = $this->change($this->addTable('round'), ['wheelchairSpaces' => [2, 4, 9]]);

        $table = $this->change($table, ['seats' => 6]);
        self::assertSame([2, 4], $table['wheelchairSpaces']);

        $table = $this->change($table, ['unusableSeats' => [4]]);
        self::assertSame([2], $table['wheelchairSpaces']);

        self::assertSame([], $this->change($table, ['shape' => 'cocktail'])['wheelchairSpaces']);
    }

    #[Test]
    public function everyCopyOfATableKeepsItsSpaces(): void
    {
        $table = $this->change($this->addTable('rectangular'), ['wheelchairSpaces' => [1, 6]]);

        $this->as('POST', $this->tables() . '/' . $table['id'] . '/duplicate', null, '"' . $table['version'] . '"');
        self::assertSame(201, $this->statusCode());
        $this->as('POST', $this->plan() . '/furniture/duplicate', ['items' => [['kind' => 'table', 'id' => $table['id'], 'version' => $table['version']]]]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([[1, 6], [1, 6], [1, 6]], Vec\map($this->tablesNow(), static fn (array $one): mixed => $one['wheelchairSpaces']));

        $copy = Type\shape(['id' => Type\string()], true)->coerce($this->as('POST', '/api/events/' . $this->eventId . '/duplicate', ['startsAt' => '2026-12-14T16:00'])['event'] ?? null)['id'];
        self::assertSame(201, $this->statusCode());
        $copied = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planOf($this->as('GET', '/api/events/' . $copy . '/seating-plan'))['tables']);
        self::assertSame([1, 6], $copied[0]['wheelchairSpaces']);
    }

    #[Test]
    public function undoingADeleteBringsTheSpacesBack(): void
    {
        $table = $this->change($this->addTable('round'), ['wheelchairSpaces' => [3]]);
        $this->as('POST', $this->plan() . '/furniture/delete', ['items' => [['kind' => 'table', 'id' => $table['id'], 'version' => $table['version']]]]);
        self::assertSame(200, $this->statusCode());

        $this->as('POST', $this->plan() . '/furniture/restore', ['items' => [[
            'kind' => 'table', 'name' => $table['name'], 'sectionId' => null, 'xCm' => $table['xCm'], 'yCm' => $table['yCm'],
            'shape' => 'round', 'seats' => 10, 'widthCm' => 180, 'unusableSeats' => [], 'wheelchairSpaces' => [3],
        ]]]);

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([3], $this->tablesNow()[0]['wheelchairSpaces']);
    }

    /** @return array<string, mixed> */
    private function addTable(string $shape): array
    {
        $body = $this->as('POST', $this->tables(), ['shape' => $shape]);
        self::assertSame(201, $this->statusCode());
        $id = Type\string()->coerce($body['tableId'] ?? null);

        return Iter\first(Vec\filter($this->tablesOf($body), static fn (array $table): bool => $table['id'] === $id)) ?? self::fail('no table');
    }

    /**
     * @param array<string, mixed> $table
     * @param array<string, mixed> $fields
     *
     * @return array<string, mixed>
     */
    private function change(array $table, array $fields): array
    {
        $id = Type\string()->coerce($table['id']);
        $body = $this->as('PATCH', $this->tables() . '/' . $id, $fields, '"' . Type\int()->coerce($table['version']) . '"');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Iter\first(Vec\filter($this->tablesOf($body), static fn (array $one): bool => $one['id'] === $id)) ?? self::fail('no table');
    }

    private function guest(string $name): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'companions' => []]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['guest' => Type\shape(['id' => Type\string()], true)], true)->coerce($body)['guest']['id'];
    }

    private function seat(string $guest, string $table, int $seat): void
    {
        $this->as('POST', $this->plan() . '/guests/seat', ['guestId' => $guest, 'kind' => 'table', 'placeId' => $table, 'seat' => $seat, 'justGuest' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @return list<array<string, mixed>> */
    private function tablesNow(): array
    {
        return $this->tablesOf($this->as('GET', $this->plan()));
    }

    /** @return list<array<string, mixed>> */
    private function tablesOf(mixed $body): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planOf($body)['tables']);
    }

    /** @return array{tables: mixed, counts: array<string, int>, ...} */
    private function planNow(): array
    {
        return $this->planOf($this->as('GET', $this->plan()));
    }

    /** @return array{tables: mixed, counts: array<string, int>, ...} */
    private function planOf(mixed $body): array
    {
        $seating = Type\dict(Type\string(), Type\mixed())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($body)['seating'] ?? null);

        return Type\shape(['tables' => Type\mixed(), 'counts' => Type\dict(Type\string(), Type\int())], true)->coerce($seating['plan'] ?? null);
    }

    private function plan(): string
    {
        return '/api/events/' . $this->eventId . '/seating-plan';
    }

    private function tables(): string
    {
        return $this->plan() . '/tables';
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

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null, ?string $ifMatch = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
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
