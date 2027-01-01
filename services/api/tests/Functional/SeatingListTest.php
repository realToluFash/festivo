<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\AuditLog\AuditEntryView;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Seating\Controller\SeatingListController;
use App\Domain\Seating\GuestSeater;
use App\Domain\Seating\PastedList\ListSavePruner;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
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
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

final class SeatingListTest extends ApiTestCase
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
    public function aListSeatsEachPartyAtItsTableInOneSaveAndEveryOpenPlanHearsOfIt(): void
    {
        [$four, $five] = [$this->addTable(8), $this->addTable(8)];
        $ada = $this->guest('Ada Obi', [null], 'coming');
        $held = $this->companionOf($ada);
        $tunde = $this->guest('Tunde Bello', reply: 'coming');
        $kemi = $this->guest('Kemi Ade');
        self::service(RecordingHub::class)->published = [];

        $answer = $this->seatList([$four => [$tunde, $ada, $held], $five => [$kemi]]);

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertCount(4, $answer['moves']);
        self::assertFalse($answer['apart']);
        self::assertSame([[1, $ada], [2, $held], [3, $tunde]], $this->seatedAt($four));
        self::assertSame([[1, $kemi]], $this->seatedAt($five));
        self::assertNotEmpty(self::service(RecordingHub::class)->published);
        self::assertSame(4, (int) self::em()->getConnection()->fetchOne("SELECT COUNT(*) FROM audit_entries WHERE action = 'seating.guest_moved' AND changes::jsonb->'source'->>1 = 'list'"));
        $entries = self::em()->getRepository(AuditEntry::class)->findBy(['action' => GuestSeater::MOVED]);
        $words = self::service(TranslatorInterface::class)->trans('audit.what.seating.guest_moved.list', ['target' => 'Kemi Ade'], 'messages', 'en');
        self::assertContains($words, Vec\map(self::service(AuditEntryView::class)->shown($this->owner, 'en', ...$entries), static fn (array $entry): mixed => $entry['what']));
    }

    #[Test]
    public function peopleChangePlacesBetweenTwoFullTablesAndUndoPutsThemBack(): void
    {
        [$four, $five] = [$this->addTable(2), $this->addTable(2)];
        [$ada, $bola, $chidi, $dayo] = [$this->guest('Ada Obi'), $this->guest('Bola Ade'), $this->guest('Chidi Eze'), $this->guest('Dayo Alli')];
        $this->seat($ada, $four);
        $this->seat($bola, $four);
        $this->seat($chidi, $five);
        $this->seat($dayo, $five);

        $moves = $this->seatList([$four => [$chidi, $dayo], $five => [$ada, $bola]])['moves'];

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([[1, $chidi], [2, $dayo]], $this->seatedAt($four));
        self::assertSame([[1, $ada], [2, $bola]], $this->seatedAt($five));

        $answer = $this->undo($moves);

        self::assertSame([[], []], [$answer['stayed'], $answer['changed']]);
        self::assertSame([[1, $ada], [2, $bola]], $this->seatedAt($four));
        self::assertSame([[1, $chidi], [2, $dayo]], $this->seatedAt($five));
    }

    #[Test]
    public function undoKeepsWhoeverIsBlockedInTurnAndPutsEveryoneElseBack(): void
    {
        [$four, $five, $six] = [$this->addTable(1), $this->addTable(1), $this->addTable(4)];
        [$ada, $tunde, $kemi] = [$this->guest('Ada Obi'), $this->guest('Tunde Bello'), $this->guest('Kemi Ade')];
        $this->seat($ada, $four);
        $this->seat($tunde, $five);
        $moves = $this->seatList([$five => [$ada], $six => [$tunde, $kemi]])['moves'];
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $late = $this->guest('Late Comer');
        $this->seat($late, $four);

        $answer = $this->undo($moves);

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame([$ada, $tunde], $answer['stayed'], 'Ada stays in the chair that was Tunde’s, so Tunde stays too');
        self::assertSame([], $answer['changed']);
        self::assertSame([[1, $late]], $this->seatedAt($four));
        self::assertSame([[1, $ada]], $this->seatedAt($five));
        self::assertNull($this->guestNow($kemi)['seat']);
    }

    #[Test]
    public function undoKeepsEveryoneDownAChainOfBlockedChairs(): void
    {
        [$four, $five, $six, $seven] = [$this->addTable(1), $this->addTable(1), $this->addTable(1), $this->addTable(4)];
        [$ada, $tunde, $kemi] = [$this->guest('Ada Obi'), $this->guest('Tunde Bello'), $this->guest('Kemi Ade')];
        $this->seat($ada, $four);
        $this->seat($tunde, $five);
        $this->seat($kemi, $six);
        $moves = $this->seatList([$seven => [$kemi], $six => [$tunde], $five => [$ada]])['moves'];
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->seat($this->guest('Late Comer'), $four);

        $answer = $this->undo($moves);

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame([$kemi, $tunde, $ada], $answer['stayed']);
        self::assertSame([[1, $ada]], $this->seatedAt($five));
        self::assertSame([[1, $tunde]], $this->seatedAt($six));
        self::assertSame([[1, $kemi]], $this->seatedAt($seven));
    }

    #[Test]
    public function undoNamesWhoeversSeatChangedSinceAndPassesOverAGuestOffTheList(): void
    {
        [$four, $five] = [$this->addTable(4), $this->addTable(4)];
        [$ada, $tunde, $kemi] = [$this->guest('Ada Obi'), $this->guest('Tunde Bello'), $this->guest('Kemi Ade')];
        $moves = $this->seatList([$four => [$ada, $tunde, $kemi]])['moves'];
        $this->seat($ada, $five);
        self::em()->getConnection()->executeStatement('UPDATE guests SET removed_at = NOW() WHERE id = :id', ['id' => $tunde]);
        self::em()->clear();

        $answer = $this->undo($moves);

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame([[], [$ada]], [$answer['stayed'], $answer['changed']]);
        self::assertSame([[1, $ada]], $this->seatedAt($five));
        self::assertNull($this->guestNow($kemi)['seat']);
    }

    #[Test]
    public function whateverChangedSinceTheCheckIsNamedAndNobodyIsSeated(): void
    {
        [$four, $five, $six] = [$this->addTable(2), $this->addTable(2), $this->addTable(4)];
        [$ada, $bola, $chidi, $dayo, $efe] = [$this->guest('Ada Obi'), $this->guest('Bola Ade'), $this->guest('Chidi Eze'), $this->guest('Dayo Alli'), $this->guest('Efe Uzo')];
        $names = [$four => 'Old name', $five => $this->nameOf($five), $six => $this->nameOf($six)];
        $gone = Uuid::v7()->toRfc4122();
        $this->seat($bola, $six);
        $this->reply($chidi, 'notComing');
        $this->seat($efe, $five);

        $answer = $this->sent([
            ['tableId' => $four, 'name' => $names[$four], 'people' => [['guestId' => $chidi, 'at' => null]]],
            ['tableId' => $gone, 'name' => 'Table 9', 'people' => [['guestId' => $dayo, 'at' => $six]]],
            ['tableId' => $five, 'name' => $names[$five], 'people' => [['guestId' => $bola, 'at' => null], ['guestId' => $ada, 'at' => null], ['guestId' => $gone, 'at' => null]]],
        ], 'one');

        self::assertSame(409, $this->statusCode());
        self::assertSame('https://soirely.com/errors/seating_list_changed', $answer['type'] ?? null);
        self::assertSame([
            ['kind' => 'renamed', 'tableId' => $four, 'to' => $this->nameOf($four)],
            ['kind' => 'notComing', 'guestId' => $chidi],
            ['kind' => 'gone', 'tableId' => $gone],
            ['kind' => 'unseated', 'guestId' => $dayo],
            ['kind' => 'moved', 'guestId' => $bola, 'to' => $names[$six]],
            ['kind' => 'removed', 'guestId' => $gone],
        ], $answer['changes'] ?? null);
        self::assertNull($this->guestNow($ada)['seat']);
    }

    #[Test]
    public function aTableFilledSinceTheCheckSaysHowManyTooManyAndUnusableChairsNeverCount(): void
    {
        $four = $this->addTable(4);
        $this->changeTable($four, ['unusableSeats' => [2]]);
        [$ada, $bola, $chidi] = [$this->guest('Ada Obi'), $this->guest('Bola Ade'), $this->guest('Chidi Eze')];
        $this->seat($this->guest('Efe Uzo'), $four);

        $answer = $this->seatList([$four => [$ada, $bola, $chidi]]);

        self::assertSame(409, $this->statusCode());
        self::assertSame([['kind' => 'filled', 'tableId' => $four, 'over' => 1]], $answer['changes'] ?? null);
        self::assertCount(1, $this->seatedAt($four));
    }

    #[Test]
    public function theSameKeyAgainAnswersAsItFirstDidAndSeatsNobodyTwice(): void
    {
        $four = $this->addTable(4);
        $ada = $this->guest('Ada Obi');
        $list = [['tableId' => $four, 'name' => $this->nameOf($four), 'people' => [['guestId' => $ada, 'at' => null]]]];
        $first = $this->sent($list, 'one');

        $again = $this->sent($list, 'one');

        self::assertSame(200, $this->statusCode(), Json\encode($again));
        self::assertEquals($first['moves'], $again['moves']);
        self::assertSame([[1, $ada]], $this->seatedAt($four));
        self::assertSame(1, (int) self::em()->getConnection()->fetchOne("SELECT COUNT(*) FROM audit_entries WHERE action = 'seating.guest_moved'"));

        $this->sent([['tableId' => $four, 'name' => 'Other', 'people' => []]], 'one');
        self::assertSame(422, $this->statusCode());
        self::assertSame('https://soirely.com/errors/idempotency_key_reused', $this->last()['type'] ?? null);
    }

    #[Test]
    public function someoneAlreadyAtTheirTableIsNotMoved(): void
    {
        $four = $this->addTable(4);
        [$ada, $bola] = [$this->guest('Ada Obi'), $this->guest('Bola Ade')];
        $this->seat($ada, $four, 3);

        $answer = $this->seatList([$four => [$ada, $bola]]);

        self::assertSame([$bola], Vec\map($answer['moves'], static fn (array $move): mixed => $move['guestId']));
        self::assertSame([[3, $ada], [4, $bola]], $this->seatedAt($four));
    }

    #[Test]
    public function aPersonOrATableTwiceIsRefusedAndSoIsAListWithNoKey(): void
    {
        $four = $this->addTable(4);
        $ada = $this->guest('Ada Obi');
        $one = ['tableId' => $four, 'name' => $this->nameOf($four), 'people' => [['guestId' => $ada, 'at' => null]]];

        $this->sent([$one, ['tableId' => Uuid::v7()->toRfc4122()] + $one], 'one');
        self::assertSame(422, $this->statusCode());
        $this->sent([$one, ['people' => []] + $one], 'one');
        self::assertSame(422, $this->statusCode());
        $this->sent([$one], null);
        self::assertSame(400, $this->statusCode());
        self::assertSame([], $this->seatedAt($four));
    }

    #[Test]
    public function aListOfMorePeopleThanTheMostIsRefused(): void
    {
        $people = Vec\map(Vec\range(0, SeatingListController::MOST_PEOPLE), static fn (int $one): array => ['guestId' => 'guest-' . $one, 'at' => null]);

        $answer = $this->sent([['tableId' => Uuid::v7()->toRfc4122(), 'name' => 'Table 4', 'people' => $people]], 'one');

        self::assertSame(422, $this->statusCode());
        $violations = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($answer['violations'] ?? null);
        $words = self::service(TranslatorInterface::class)->trans('validation.seating_list_too_many', ['{most}' => SeatingListController::MOST_PEOPLE], 'messages', 'en');
        self::assertSame(['tables', $words], [$violations[0]['propertyPath'] ?? null, $violations[0]['message'] ?? null]);
    }

    #[Test]
    public function itNeedsSeatingManageAndAnotherOrganisationsEventIsNotFound(): void
    {
        $viewer = $this->member('viewer@ire.events', SeededRole::Member, EventRole::CanView);
        $this->sent([], 'one', $viewer);
        self::assertSame(403, $this->statusCode());

        $stranger = $this->account('owner@other.events');
        self::service(OrganisationFounder::class)->found($stranger, 'Other', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->sent([], 'one', $stranger);
        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function undoBringsBackTheAutoSeatProposalOfThoseItSeated(): void
    {
        $four = $this->addTable(4);
        $ada = $this->guest('Ada Obi', reply: 'coming');
        $this->as($this->owner, 'POST', $this->plan() . '/auto-seat');
        $proposed = fn (): mixed => Type\dict(Type\string(), Type\mixed())->coerce($this->planNow())['proposal'] ?? null;
        $before = $proposed();
        self::assertNotNull($before);

        $moves = $this->seatList([$four => [$ada]])['moves'];
        self::assertNull($proposed());

        $this->undo($moves);
        self::assertEquals($before, $proposed());
    }

    #[Test]
    public function aKeyIsForgottenAfterADay(): void
    {
        $four = $this->addTable(4);
        $this->seatList([$four => [$this->guest('Ada Obi')]]);
        $pruner = self::service(ListSavePruner::class);
        self::assertSame(0, $pruner->prune());
        self::em()->getConnection()->executeStatement("UPDATE seating_list_saves SET saved_at = saved_at - INTERVAL '25 hours'");

        self::assertSame(1, $pruner->countPrunable());
        self::assertSame(1, $pruner->prune());
    }

    /**
     * @param array<string, list<string>> $list each table's people, as the plan has them now
     *
     * @return array{moves: list<array<string, mixed>>, apart: bool, ...}
     */
    private function seatList(array $list, string $key = 'one'): array
    {
        $body = $this->sent(Vec\map_with_key($list, fn (string $table, array $people): array => [
            'tableId' => $table,
            'name' => $this->nameOf($table),
            'people' => Vec\map($people, fn (string $guest): array => ['guestId' => $guest, 'at' => Type\nullable(Type\shape(['id' => Type\string()], true))->coerce($this->guestNow($guest)['seat'])['id'] ?? null]),
        ]), $key);

        return ['moves' => Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($body['moves'] ?? []), 'apart' => true === ($body['apart'] ?? null)] + $body;
    }

    /** @return array<string, mixed> */
    private function sent(mixed $tables, ?string $key, ?User $by = null): array
    {
        return $this->as($by ?? $this->owner, 'POST', $this->plan() . '/guests/seat-list', ['tables' => $tables], key: $key);
    }

    /** @return array<string, mixed> */
    private function undo(mixed $moves): array
    {
        return $this->as($this->owner, 'POST', $this->plan() . '/guests/undo', ['moves' => $moves, 'keepTaken' => true]);
    }

    private function nameOf(string $table): string
    {
        return Type\string()->coerce($this->itemNow('tables', $table)['name']);
    }

    private function companionOf(string $guest): string
    {
        $one = Iter\first(Vec\filter($this->guestsNow(), static fn (array $one): bool => $guest === ($one['leadId'] ?? null))) ?? self::fail('no companion');

        return Type\string()->coerce($one['id']);
    }

    /** @param list<?string> $companions */
    private function guest(string $name, array $companions = [], ?string $reply = null): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', [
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

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    /** @return array<string, mixed> */
    private function as(User $user, string $method, string $path, mixed $body = null, ?string $ifMatch = null, ?string $key = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            ...null === $key ? [] : ['HTTP_IDEMPOTENCY_KEY' => $key],
            ...null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch],
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }
}
