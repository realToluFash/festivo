<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Guest\Model\PageReply;
use App\Domain\Guest\Reply\GuestAnswers;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\SeatingPlan;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\GuestReply;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\TableShape;
use App\Locale\NameNormaliser;
use App\Repository\GuestRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Type;
use Psl\Vec;

/** Auto-seat by group (sc-4019): Propose seats nobody, Accept a table or all of them with sc-4013's Undo, a table changed since refused, Discard, the proposal kept true to seating by hand, permissions, and no credits. */
final class AutoSeatTest extends ApiTestCase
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

    #[Test]
    public function proposeSeatsNobodyAndItsChairsStayFreeInEveryCount(): void
    {
        $table = $this->addTable();
        $seated = $this->guest('Ngozi Eze', reply: 'coming');
        $this->seat($seated, $table);
        $ada = $this->guest('Ada Obi', ['Chidi Obi'], reply: 'coming');
        $bola = $this->guest('Bola Ade', reply: 'coming');
        $maybe = $this->guest('Kemi Ade', reply: 'maybe');

        $answer = $this->propose();

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['guests' => 3, 'tables' => 1, 'leftOver' => 0], $answer['proposed'] ?? null);
        $proposal = $this->proposalNow() ?? self::fail('no proposal');
        self::assertSame('Person', $proposal['by']);
        self::assertSame([[$table, false, [[2, $ada], [3, $this->companion('Chidi Obi')], [4, $bola]]]], $this->proposedTables($proposal));
        self::assertSame([[1, $seated]], $this->seatedAt($table), 'nobody already seated moves');
        self::assertSame(1, $this->planNow()['counts']['seatedGuests']);
        self::assertNull($this->guestNow($ada)['seat']);
        self::assertNull($this->guestNow($maybe)['seat']);
    }

    #[Test]
    public function acceptAllSeatsEveryoneExactlyAsProposedAndUndoBringsTheProposalBack(): void
    {
        $table = $this->addTable();
        $ada = $this->guest('Ada Obi', ['Chidi Obi'], reply: 'coming');
        $this->propose();
        $proposed = $this->proposedTables($this->proposalNow() ?? self::fail('no proposal'));

        $answer = $this->accept();

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([$table], $answer['accepted']);
        self::assertSame([], $answer['refused']);
        self::assertSame($proposed[0][2], $this->seatedAt($table));
        self::assertNull($this->proposalNow());

        $this->undo(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($answer['moves']));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([], $this->seatedAt($table));
        self::assertSame($proposed, $this->proposedTables($this->proposalNow() ?? self::fail('the proposal did not come back')));
        self::assertNull($this->guestNow($ada)['seat']);
    }

    #[Test]
    public function aTableChangedSinceIsRefusedAndAcceptAllSeatsTheOthers(): void
    {
        $one = $this->addTable(3);
        $two = $this->addTable(3);
        $this->guest('Ada Obi', ['Chidi Obi'], reply: 'coming');
        $this->guest('Bola Ade', ['Tunde Ade'], reply: 'coming');
        $this->propose();
        $changed = $this->proposedTables($this->proposalNow() ?? self::fail('no proposal'))[0][0];
        $other = $changed === $one ? $two : $one;
        $this->changeTable($changed, ['unusableSeats' => [3]]);

        self::assertSame([[$changed, true], [$other, false]], Vec\map($this->proposedTables($this->proposalNow() ?? self::fail('no proposal')), static fn (array $t): array => [$t[0], $t[1]]));

        $this->as($this->owner, 'POST', $this->plan() . '/auto-seat/accept', ['tableIds' => [$changed]]);
        self::assertSame(409, $this->statusCode());
        self::assertSame('https://soirely.com/errors/seating_proposal_changed', $this->last()['type'] ?? null);

        $answer = $this->accept();

        self::assertSame([$other], $answer['accepted']);
        self::assertSame([$changed], $answer['refused']);
        self::assertCount(2, $this->seatedAt($other));
        self::assertSame([], $this->seatedAt($changed));
        self::assertSame([[$changed, true]], Vec\map($this->proposedTables($this->proposalNow() ?? self::fail('the refused table lost its proposal')), static fn (array $t): array => [$t[0], $t[1]]));
    }

    #[Test]
    public function seatingAProposedGuestByHandTakesThemOutOfTheProposal(): void
    {
        $table = $this->addTable();
        $elsewhere = $this->addTable();
        $ada = $this->guest('Ada Obi', reply: 'coming');
        $bola = $this->guest('Bola Ade', reply: 'coming');
        $this->propose();
        $at = $this->proposedTables($this->proposalNow() ?? self::fail('no proposal'))[0][0];
        $other = $at === $table ? $elsewhere : $table;

        $this->seat($ada, $other);

        $left = $this->proposedTables($this->proposalNow() ?? self::fail('the rest of the proposal went'));
        self::assertSame([[$at, false, [[2, $bola]]]], $left);

        $this->seat($bola, $other);
        self::assertNull($this->proposalNow(), 'a proposal with nothing left in it is gone');
    }

    #[Test]
    public function aPartyThatFitsNowhereIsLeftOverWithItsReasonAndRunningAgainReplacesTheProposal(): void
    {
        $this->addTable(2);
        $big = $this->guest('Ifeanyi Okafor', ['A Okafor', 'B Okafor'], reply: 'coming');

        $answer = $this->propose();

        self::assertSame(['guests' => 0, 'tables' => 0, 'leftOver' => 3], $answer['proposed'] ?? null);
        self::assertSame([['guestId' => $big, 'size' => 3, 'reason' => 'together']], ($this->proposalNow() ?? self::fail('no proposal'))['leftOver']);

        $this->addTable(4);
        $this->propose();

        $proposal = $this->proposalNow() ?? self::fail('no proposal');
        self::assertSame([], $proposal['leftOver']);
        self::assertCount(1, $this->proposedTables($proposal));
    }

    #[Test]
    public function aHouseholdComingWithoutItsNamedGuestIsLeftOverUnderItsFirstNamedCompanion(): void
    {
        $this->addTable(2);
        $chief = $this->guest('Chief Okonkwo-Williams', [null, 'Ifeoma Okonkwo-Williams', 'Kamsi Okonkwo-Williams'], household: true);
        self::em()->clear();
        $host = self::em()->find(Guest::class, $chief) ?? self::fail('no guest');
        self::service(GuestAnswers::class)->answer($host, GuestReply::Coming, new PageReply([], null, [], false));
        self::em()->clear();
        $named = Vec\filter(self::service(GuestRepository::class)->findCompanionsOf(self::em()->find(Guest::class, $chief) ?? self::fail('no guest')), static fn (Guest $one): bool => null !== $one->getFullName());

        $answer = $this->propose();

        self::assertSame(['guests' => 0, 'tables' => 0, 'leftOver' => 3], $answer['proposed'] ?? null);
        self::assertSame(
            [['guestId' => $named[0]->getId()->toRfc4122(), 'size' => 3, 'reason' => 'together']],
            ($this->proposalNow() ?? self::fail('no proposal'))['leftOver'],
            'the party is led as Without a seat leads it, by its first named companion, though its unnamed place comes first',
        );
    }

    #[Test]
    public function discardDropsOneTablesProposalOrTheWholeOne(): void
    {
        $one = $this->addTable(2);
        $two = $this->addTable(2);
        $this->guest('Ada Obi', ['Chidi Obi'], reply: 'coming');
        $this->guest('Bola Ade', ['Tunde Ade'], reply: 'coming');
        $this->propose();
        $first = $this->proposedTables($this->proposalNow() ?? self::fail('no proposal'))[0][0];

        $this->as($this->owner, 'POST', $this->plan() . '/auto-seat/discard', ['tableIds' => [$first]]);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([$first === $one ? $two : $one], Vec\map($this->proposedTables($this->proposalNow() ?? self::fail('no proposal')), static fn (array $t): string => $t[0]));

        $this->as($this->owner, 'POST', $this->plan() . '/auto-seat/discard');

        self::assertSame(200, $this->statusCode());
        self::assertNull($this->proposalNow());
        self::assertSame([], $this->seatedAt($one));
    }

    #[Test]
    public function aRunUsesNoCreditsAndNeedsNoPlan(): void
    {
        $this->addTable();
        $this->guest('Ada Obi', reply: 'coming');
        $connection = self::em()->getConnection();
        $before = [$connection->fetchOne('SELECT SUM(credit_balance) FROM billing_accounts'), $connection->fetchOne('SELECT COUNT(*) FROM usage_records')];

        $this->propose();
        self::assertSame(200, $this->statusCode());
        $this->accept();
        self::assertSame(200, $this->statusCode());
        $this->propose();
        $this->as($this->owner, 'POST', $this->plan() . '/auto-seat/discard');
        self::assertSame(200, $this->statusCode());

        self::assertSame($before, [$connection->fetchOne('SELECT SUM(credit_balance) FROM billing_accounts'), $connection->fetchOne('SELECT COUNT(*) FROM usage_records')]);
    }

    #[Test]
    public function fiveHundredGuestsAtSixtyTablesAreProposedInUnderThreeSecondsAndReadBackAfterAPartAccept(): void
    {
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $plan = self::em()->getRepository(SeatingPlan::class)->findOneBy(['event' => $event]) ?? self::fail('no plan');
        Iter\apply(Vec\range(0, 59), static fn (int $n) => self::em()->persist(new SeatingTable($plan, 'Table ' . ($n + 1), NameNormaliser::key('Table ' . ($n + 1)), TableShape::Round, 120 + 240 * ($n % 10), 150 + 300 * Math\div($n, 10), null)));
        self::em()->flush();
        self::em()->getConnection()->executeStatement(
            "INSERT INTO guests (id, event_id, full_name, name_key, position, reply, replied_at, created_at, updated_at, link_token, check_in_code) SELECT gen_random_uuid(), :event, 'Seeded ' || n, 'seeded ' || n, n, 'coming', NOW(), NOW(), NOW(), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43) FROM generate_series(1, 500) AS n",
            ['event' => $this->eventId],
        );
        $started = \hrtime(true);

        $answer = $this->propose();

        self::assertLessThan(3.0, (\hrtime(true) - $started) / 1e9);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['guests' => 500, 'tables' => 50, 'leftOver' => 0], $answer['proposed'] ?? null);
        $tables = $this->proposedTables($this->proposalNow() ?? self::fail('no proposal'));
        $this->as($this->owner, 'POST', $this->plan() . '/auto-seat/accept', ['tableIds' => Vec\map(Vec\take($tables, 25), static fn (array $t): string => $t[0])]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $started = \hrtime(true);

        $proposal = $this->proposalNow() ?? self::fail('no proposal');

        self::assertLessThan(3.0, (\hrtime(true) - $started) / 1e9);
        self::assertCount(25, $this->proposedTables($proposal));
    }

    #[Test]
    public function withoutSeatingManageItIs403AndAnotherOrganisationsEventIs404(): void
    {
        $table = $this->addTable();
        $this->guest('Ada Obi', reply: 'coming');
        $this->propose();
        $viewer = $this->member('viewer@ire.events', SeededRole::Member, EventRole::CanView);
        $stranger = $this->account('stranger@else.where');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();

        foreach ([[$viewer, 403], [$stranger, 404]] as [$who, $status]) {
            foreach (['/auto-seat', '/auto-seat/accept', '/auto-seat/discard'] as $path) {
                $this->as($who, 'POST', $this->plan() . $path);
                self::assertSame($status, $this->statusCode(), $path);
            }
        }

        self::assertSame([], $this->seatedAt($table));
        self::assertNotNull($this->proposalNow());
    }

    /** @return array<string, mixed> */
    private function propose(): array
    {
        return $this->as($this->owner, 'POST', $this->plan() . '/auto-seat');
    }

    /** @return array{accepted: mixed, refused: mixed, moves: mixed} */
    private function accept(): array
    {
        $body = $this->as($this->owner, 'POST', $this->plan() . '/auto-seat/accept');

        return ['accepted' => $body['accepted'] ?? null, 'refused' => $body['refused'] ?? null, 'moves' => $body['moves'] ?? []];
    }

    /** @return ?array{by: string, leftOver: mixed, tables: mixed, ...} */
    private function proposalNow(): ?array
    {
        $body = $this->as($this->owner, 'GET', $this->plan());
        $plan = Type\dict(Type\string(), Type\mixed())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($body['seating'] ?? null)['plan'] ?? null);

        return null === $plan['proposal'] ? null : Type\shape(['by' => Type\string(), 'leftOver' => Type\mixed(), 'tables' => Type\mixed()], true)->coerce($plan['proposal']);
    }

    /**
     * @param array{tables: mixed, ...} $proposal
     *
     * @return list<array{0: string, 1: bool, 2: list<array{0: int, 1: string}>}>
     */
    private function proposedTables(array $proposal): array
    {
        $tables = Type\vec(Type\shape(['tableId' => Type\string(), 'changed' => Type\bool(), 'seats' => Type\vec(Type\shape(['seat' => Type\int(), 'guestId' => Type\string()]))]))->coerce($proposal['tables']);

        return Vec\map($tables, static fn (array $t): array => [$t['tableId'], $t['changed'], Vec\map($t['seats'], static fn (array $s): array => [$s['seat'], $s['guestId']])]);
    }

    private function companion(string $name): string
    {
        foreach ($this->guestsNow() as $guest) {
            if ($name === $guest['fullName']) {
                return Type\string()->coerce($guest['id']);
            }
        }

        self::fail('no ' . $name);
    }

    private function guest(string $name, array $companions = [], ?string $reply = null, bool $household = false): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', [
            ...$household ? ['invitedAsHousehold' => true] : [],
            'fullName' => $name,
            'companions' => Vec\map($companions, static fn (?string $companion): array => ['fullName' => $companion]),
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['guest' => Type\shape(['id' => Type\string()], true)], true)->coerce($body)['guest']['id'];

        if (null !== $reply) {
            $this->reply($id, $reply);
        }

        return $id;
    }

    private function reply(string $guest, string $answer): void
    {
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests/' . $guest . '/record-reply', ['answer' => $answer, 'how' => 'phone', 'replace' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @return array{moves: list<array<string, mixed>>, apart: bool, ...} */
    private function seat(string $guest, string $table, ?int $seat = null, bool $justGuest = false): array
    {
        $body = $this->as($this->owner, 'POST', $this->plan() . '/guests/seat', ['guestId' => $guest, 'kind' => 'table', 'placeId' => $table, 'seat' => $seat, 'justGuest' => $justGuest]);

        return 200 === $this->statusCode()
            ? Type\shape(['moves' => Type\vec(Type\dict(Type\string(), Type\mixed())), 'apart' => Type\bool()], true)->coerce($body)
            : ['moves' => [], 'apart' => false];
    }

    /** @param list<array<string, mixed>> $moves */
    private function undo(array $moves): void
    {
        $this->as($this->owner, 'POST', $this->plan() . '/guests/undo', ['moves' => $moves]);
    }

    private function addTable(int $seats = 10): string
    {
        $body = $this->as($this->owner, 'POST', $this->plan() . '/tables', ['shape' => 'round']);
        $id = Type\string()->coerce($body['tableId'] ?? null);

        if (10 !== $seats) {
            $this->changeTable($id, ['seats' => $seats]);
        }

        return $id;
    }

    /** @param array<string, mixed> $fields */
    private function changeTable(string $table, array $fields, int $expected = 200): void
    {
        $this->changeItem('tables', $table, $fields, $expected);
    }

    /** @param array<string, mixed> $fields */
    private function changeItem(string $kind, string $id, array $fields, int $expected = 200): void
    {
        $this->as($this->owner, 'PATCH', $this->plan() . '/' . $kind . '/' . $id, $fields, '"' . $this->versionOf($kind, $id) . '"');
        self::assertSame($expected, $this->statusCode(), Json\encode($this->last()));
    }

    private function versionOf(string $kind, string $id): int
    {
        return Type\int()->coerce($this->itemNow('seats' === $kind ? 'singleSeats' : $kind, $id)['version']);
    }

    /** @return array<string, mixed> */
    private function itemNow(string $list, string $id): array
    {
        foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planNow()[$list]) as $item) {
            if ($item['id'] === $id) {
                return $item;
            }
        }

        self::fail('no ' . $id . ' in ' . $list);
    }

    /** @return list<array{0: int, 1: string}> */
    private function seatedAt(string $id, string $list = 'tables'): array
    {
        $seated = Type\vec(Type\shape(['seat' => Type\int(), 'guestId' => Type\string()]))->coerce($this->itemNow($list, $id)['seated']);

        return Vec\map($seated, static fn (array $one): array => [$one['seat'], $one['guestId']]);
    }

    /** @return array<string, mixed> */
    private function guestNow(string $id): array
    {
        foreach ($this->guestsNow() as $guest) {
            if ($guest['id'] === $id) {
                return $guest;
            }
        }

        self::fail('no guest ' . $id);
    }

    /** @return list<array<string, mixed>> */
    private function guestsNow(): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planNow()['guests']);
    }

    /** @return array{counts: array<string, int>, guests: mixed, tables: mixed, rows: mixed, singleSeats: mixed, ...} */
    private function planNow(): array
    {
        $body = $this->as($this->owner, 'GET', $this->plan());
        $seating = Type\dict(Type\string(), Type\mixed())->coerce($body['seating'] ?? null);

        return Type\shape([
            'counts' => Type\dict(Type\string(), Type\int()),
            'guests' => Type\mixed(),
            'tables' => Type\mixed(),
            'rows' => Type\mixed(),
            'singleSeats' => Type\mixed(),
        ], true)->coerce($seating['plan'] ?? null);
    }

    private function newEvent(User $by, Organisation $organisation): string
    {
        $body = $this->as($by, 'POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2030-06-12T16:00',
            'endsAt' => '2030-06-13T02:00',
            'timeZone' => 'Africa/Lagos',
            'currency' => 'NGN',
        ]);
        self::assertSame(201, $this->statusCode());
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::em()->getConnection()->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as($by, 'POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function plan(): string
    {
        return '/api/events/' . $this->eventId . '/seating-plan';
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
