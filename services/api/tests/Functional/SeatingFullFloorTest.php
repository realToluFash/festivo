<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\User;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** Add table, Add row, Add seat and Duplicate in a 60 m × 40 m room, before its floor fills, as it fills and after (sc-126260). */
final class SeatingFullFloorTest extends ApiTestCase
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    /** What every add answers within (sc-126260): the median holds a table past the full floor to it, so one stall on a shared runner is not a red (sc-155328). */
    private const float WITHIN_S = 2.0;

    private const float ONE_TABLE_WITHIN_S = 5.0;

    private const int PAST_THE_FULL_FLOOR = 20;

    /** Half the stack's 128 MB, so a request fits beside everything else a worker holds. */
    private const int REQUEST_MEMORY_BYTES = 64 * 1024 * 1024;

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    /** @var list<array{name: string, seconds: float}> */
    private array $adds = [];

    /** @var non-negative-int|null */
    private ?int $fullAt = null;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Ada Owner', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEvent();
        $this->as($this->owner, 'POST', $this->plan(), ['roomName' => 'Main hall', 'widthCm' => 6000, 'lengthCm' => 4000]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function addTableKeepsAddingRoundTablesPastAFullFloorAndSoDoTheOtherAdds(): void
    {
        $tables = [];

        while (null === $this->fullAt || Iter\count($tables) < $this->fullAt + self::PAST_THE_FULL_FLOOR) {
            $table = $this->added('tables', 'tableId', ['shape' => 'round']);
            self::assertSame('Table ' . (Iter\count($tables) + 1), $table['name']);

            if ([] !== $tables && null === $this->fullAt && [3000, 2000] === [$table['xCm'], $table['yCm']]) {
                $this->fullAt = Iter\count($tables);
            }

            $tables[] = $table;
            self::assertLessThan(250, Iter\count($tables), 'the floor never filled');
        }

        self::assertGreaterThanOrEqual(170, $this->fullAt);
        self::assertLessThanOrEqual(190, $this->fullAt);
        self::assertSame(Vec\fill(self::PAST_THE_FULL_FLOOR, [3000, 2000]), Vec\map(Vec\slice($tables, $this->fullAt), static fn (array $table): array => [$table['xCm'], $table['yCm']]), 'every table past the full floor sits at the centre');
        self::assertLessThan(self::WITHIN_S, $this->medianPastTheFullFloor(), 'a table past the full floor is slow: ' . $this->timings());

        $row = $this->added('rows', 'rowId');
        $this->added('seats', 'seatId');
        $this->added('tables/' . Type\string()->coerce($tables[0]['id']) . '/duplicate', 'tableId', null, $tables[0]['version']);
        $this->added('rows/' . Type\string()->coerce($row['id']) . '/duplicate', 'rowId', null, $row['version']);
    }

    #[Test]
    public function the120TableHallKeepsEveryTableWhereItWent(): void
    {
        $placed = Vec\map(Vec\range(1, 120), fn (int $_): array => $this->added('tables', 'tableId', ['shape' => 'round']));

        self::assertSame(self::HALL_120, Vec\map($placed, static fn (array $table): array => [$table['xCm'], $table['yCm']]));
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed> the item the answer names, as the plan in it has it
     */
    private function added(string $path, string $key, ?array $body = null, mixed $version = null): array
    {
        $before = \memory_get_usage();
        \memory_reset_peak_usage();
        $started = \microtime(true);
        $answer = $this->as($this->owner, 'POST', $this->plan() . '/' . $path, $body, null === $version ? null : '"' . Type\int()->coerce($version) . '"');
        $took = \microtime(true) - $started;
        self::assertSame(201, $this->statusCode(), Json\encode($answer));
        self::assertLessThan(self::REQUEST_MEMORY_BYTES, \memory_get_peak_usage() - $before, $path . ' took too much memory');
        $list = match ($key) {
            'tableId' => 'tables',
            'rowId' => 'rows',
            default => 'singleSeats',
        };
        $seating = Type\shape(['plan' => Type\dict(Type\string(), Type\mixed())], true)->coerce($answer['seating'] ?? null);

        foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($seating['plan'][$list] ?? null) as $one) {
            if ($one['id'] === $answer[$key]) {
                $name = Type\string()->coerce($one['name'] ?? $one['label'] ?? null);
                $label = 'rowId' === $key ? 'Row ' . $name : $name;
                $this->adds[] = ['name' => $label, 'seconds' => $took];
                self::assertLessThan('tables' === $path ? self::ONE_TABLE_WITHIN_S : self::WITHIN_S, $took, Str\format('%s took %.2f s (%s); %s', $label, $took, $path, $this->timings()));

                return $one;
            }
        }

        self::fail('the answer has no ' . $list . ' item ' . Json\encode($answer[$key] ?? null));
    }

    private function medianPastTheFullFloor(): ?float
    {
        return null === $this->fullAt ? null : Math\median(Vec\map(Vec\slice($this->adds, $this->fullAt, self::PAST_THE_FULL_FLOOR), static fn (array $add): float => $add['seconds']));
    }

    private function timings(): string
    {
        $median = $this->medianPastTheFullFloor();
        $slowest = Vec\take(Vec\sort($this->adds, static fn (array $a, array $b): int => $b['seconds'] <=> $a['seconds']), 5);

        return Str\format(
            'median past the full floor %s; slowest adds %s',
            null === $median ? 'not reached' : Str\format('%.2f s', $median),
            Str\join(Vec\map($slowest, static fn (array $add): string => Str\format('%s %.2f s', $add['name'], $add['seconds'])), ', '),
        );
    }

    private function newEvent(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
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

    /** Where Table 1 to Table 120 went on main before sc-126260, each Round with the defaults, added one after another. */
    private const array HALL_120 = [
        [3000, 2000], [3000, 2330], [3000, 1670], [3330, 2000], [2670, 2000], [3330, 1670],
        [3330, 2330], [2670, 1670], [2670, 2330], [3000, 2660], [3000, 1340], [3660, 2000],
        [2340, 2000], [2670, 2660], [3330, 2660], [2670, 1340], [3330, 1340], [3660, 1670],
        [3660, 2330], [2340, 1670], [2340, 2330], [3660, 1340], [3660, 2660], [2340, 1340],
        [2340, 2660], [3000, 2990], [3000, 1010], [3990, 2000], [2010, 2000], [2670, 2990],
        [3330, 2990], [2670, 1010], [3330, 1010], [3990, 1670], [3990, 2330], [2010, 1670],
        [2010, 2330], [2340, 2990], [3660, 2990], [2340, 1010], [3660, 1010], [3990, 1340],
        [3990, 2660], [2010, 1340], [2010, 2660], [3990, 1010], [3990, 2990], [2010, 1010],
        [2010, 2990], [3000, 3320], [3000, 680], [4320, 2000], [1680, 2000], [2670, 3320],
        [3330, 3320], [2670, 680], [3330, 680], [4320, 1670], [4320, 2330], [1680, 1670],
        [1680, 2330], [2340, 3320], [3660, 3320], [2340, 680], [3660, 680], [4320, 1340],
        [4320, 2660], [1680, 1340], [1680, 2660], [2010, 3320], [3990, 3320], [2010, 680],
        [3990, 680], [4320, 1010], [4320, 2990], [1680, 1010], [1680, 2990], [4320, 680],
        [4320, 3320], [1680, 680], [1680, 3320], [3000, 3650], [3000, 350], [4650, 2000],
        [1350, 2000], [2670, 3650], [3330, 3650], [2670, 350], [3330, 350], [4650, 1670],
        [4650, 2330], [1350, 1670], [1350, 2330], [2340, 3650], [3660, 3650], [2340, 350],
        [3660, 350], [4650, 1340], [4650, 2660], [1350, 1340], [1350, 2660], [2010, 3650],
        [3990, 3650], [2010, 350], [3990, 350], [4650, 1010], [4650, 2990], [1350, 1010],
        [1350, 2990], [1680, 3650], [4320, 3650], [1680, 350], [4320, 350], [4650, 680],
        [4650, 3320], [1350, 680], [1350, 3320], [4650, 350], [4650, 3650], [1350, 350],
    ];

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
