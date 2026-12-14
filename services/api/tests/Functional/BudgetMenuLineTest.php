<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Budget\QuantityResolver;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\MenuDishVariant;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Permission;
use App\Enum\Plan;
use App\Enum\RealtimeTopic;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Double\WithholdingMembershipDirectory;
use App\Tests\Traits\OnboardsAccounts;
use BcMath\Number;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** A budget line costed from the menu as guests chose it (sc-163895). */
final class BudgetMenuLineTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array MENU_LINE = ['label' => 'Catering', 'category' => 'catering', 'basis' => 'from_menu'];

    private User $owner;

    private string $eventId;

    private Organisation $organisation;

    private MenuCourse $main;

    private MenuDish $jollof;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-10-03T09:00:00+00:00'));
        $this->owner = $this->account('owner@ire.events');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->live($this->organisation);
    }

    #[Test]
    public function withNoMenuTheLineCostsNothingAndSaysSo(): void
    {
        $line = $this->add(self::MENU_LINE);

        self::assertSame(['count' => 0, 'source' => 'accepted', 'reason' => QuantityResolver::NO_MENU], $line['quantity']);
        self::assertSame([null, null], [$line['rate'], $line['amount']]);
        $budget = $this->budget();
        self::assertSame(['0.00', '0.00'], [$budget['confirmed'], $budget['potential']]);
        self::assertFalse(Type\mixed_dict()->coerce($budget['menu'])['hasMenu']);
    }

    #[Test]
    public function eachGuestIsCostedAtTheirPickAndEveryoneWithNoPickAtTheCoursesAverage(): void
    {
        $this->menu();
        $token = $this->coming([['fullName' => 'Chidi Okonkwo'], ['fullName' => 'Ada Obi'], ['fullName' => 'Kojo Asante']]);
        [$bisi, $chidi, $ada] = [$this->personId('Bisi Adewale'), $this->personId('Chidi Okonkwo'), $this->personId('Ada Obi')];
        $this->anonymous('/api/guest-links/meals', ['token' => $token, 'picks' => [
            ['person' => $bisi, 'course' => $this->main->getId()->toRfc4122(), 'answer' => 'chosen', 'dish' => $this->jollof->getId()->toRfc4122()],
            ['person' => $chidi, 'course' => $this->main->getId()->toRfc4122(), 'answer' => 'chefsChoice'],
            ['person' => $ada, 'course' => $this->main->getId()->toRfc4122(), 'answer' => 'skipped'],
        ]]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $line = $this->add(self::MENU_LINE);

        self::assertSame(['count' => 4, 'source' => 'accepted', 'reason' => null], $line['quantity']);
        $budget = $this->budget();
        $menu = Type\mixed_dict()->coerce($budget['menu']);
        self::assertSame('178.66', $menu['confirmed']);
        self::assertSame(['178.66', '178.66'], [$budget['confirmed'], $budget['potential']]);
        self::assertSame(0, $budget['notPriced']);
        self::assertSame(['notChosen' => 1, 'needsHost' => 0, 'menuChanged' => 0, 'notNamed' => 0], $menu['atAverage']);
        self::assertSame([3, 4], [$menu['answered'], $menu['room']]);
        $main = Type\vec(Type\mixed_dict())->coerce($menu['courses'])[1];
        self::assertSame(['Main', '48.33', '138.66'], [$main['name'], $main['average'], $main['subtotal']]);
        self::assertSame(['guests' => 1, 'subtotal' => '48.33'], $main['kitchen']);
        self::assertSame(['guests' => 1, 'subtotal' => '48.33'], $main['notChosen']);
        self::assertSame(1, $main['skipped']);
        self::assertSame(
            [['Jollof rice', 1, '42.00'], ['Pounded yam and egusi', 0, '48.00'], ['Rice and stew', null, null], ['Plate', 0, '50.00'], ['Large', 0, '60.00'], ['Kids plate', 0, '20.00']],
            Vec\map(Type\vec(Type\mixed_dict())->coerce($main['rows']), static fn (array $row): array => [$row['name'], $row['guests'], $row['cost']]),
        );
    }

    #[Test]
    public function aCompanionNotYetNamedIsCostedAtEachCoursesAverageAndOneWaitingOnTheirGuestOnlyInTheUpperFigure(): void
    {
        $this->menu();
        $this->coming([['fullName' => null]]);
        $this->add(self::MENU_LINE);
        $before = Type\mixed_dict()->coerce($this->budget()['menu']);

        self::assertSame(['notChosen' => 1, 'needsHost' => 0, 'menuChanged' => 0, 'notNamed' => 1], $before['atAverage']);
        $columns = Vec\map(Type\vec(Type\mixed_dict())->coerce($before['courses']), static fn (array $course): int => Iter\reduce(
            Type\vec(Type\shape(['guests' => Type\nullable(Type\int())], true))->coerce($course['rows']),
            static fn (int $sum, array $row): int => $sum + ($row['guests'] ?? 0),
            Type\int()->coerce($course['skipped']) + Iter\reduce(
                ['kitchen', 'notChosen', 'needsHost', 'menuChanged', 'notNamed'],
                static fn (int $sum, string $part): int => $sum + Type\shape(['guests' => Type\int()], true)->coerce($course[$part])['guests'],
                0,
            ),
        ));
        self::assertSame([2, 2], $columns);
        self::assertSame(0, Type\mixed_dict()->coerce($before['notCounted'])['waiting']);

        $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => 'Tunde Bakare', 'companions' => [['fullName' => 'Yemi Bakare']]]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $tunde = Type\shape(['id' => Type\string()], true)->coerce($this->last()['guest'] ?? null)['id'];
        $this->as('PUT', '/api/events/' . $this->eventId . '/guests/' . $tunde . '/invitation', ['how' => 'inPerson']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $after = Type\mixed_dict()->coerce($this->budget()['menu']);

        self::assertSame(1, Type\mixed_dict()->coerce($after['notCounted'])['waiting']);
        self::assertSame($before['confirmed'], $after['confirmed']);
        self::assertSame(1, new Number(Type\numeric_string()->coerce($after['potential']))->compare(Type\numeric_string()->coerce($before['potential'])));
    }

    #[Test]
    public function aGuestsPickAndAHostsPickEachPublishTheBudget(): void
    {
        $this->menu();
        $token = $this->coming([['fullName' => 'Chidi Okonkwo']]);
        $this->add(self::MENU_LINE);
        $hub = self::service(RecordingHub::class);
        $topic = RealtimeTopic::EventBudget->for($this->eventId);
        $added = $hub->lastOn($topic) ?? self::fail('nothing published');

        $this->anonymous('/api/guest-links/meals', ['token' => $token, 'picks' => [
            ['person' => $this->personId('Bisi Adewale'), 'course' => $this->main->getId()->toRfc4122(), 'answer' => 'chosen', 'dish' => $this->jollof->getId()->toRfc4122()],
        ]]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $guestPicked = $hub->lastOn($topic) ?? self::fail('nothing published');
        self::assertNotSame($added, $guestPicked);

        $this->as('PUT', '/api/events/' . $this->eventId . '/menu/picks/people/' . $this->personId('Chidi Okonkwo') . '/courses/' . $this->main->getId()->toRfc4122(), ['answer' => 'chosen', 'dish' => $this->jollof->getId()->toRfc4122()]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertNotSame($guestPicked, $hub->lastOn($topic));
    }

    #[Test]
    public function theMarginCountsTheMenuLineAtWhatItCostsConfirmed(): void
    {
        $this->menu();
        $this->coming([['fullName' => 'Chidi Okonkwo']]);
        $this->add(self::MENU_LINE);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::service(PlanChanger::class)->change($organisation, Plan::Enterprise, 'Ada at Soirely', 'A test moves the plan.');
        self::em()->flush();

        $this->as('GET', '/api/events/' . $this->eventId . '/budget/margin');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $lines = Type\vec(Type\shape(['basis' => Type\string(), 'cost' => Type\shape(['confirmed' => Type\string()], true)], true))->coerce($this->last()['lines'] ?? null);

        self::assertSame([['from_menu', '116.67']], Vec\map($lines, static fn (array $line): array => [$line['basis'], $line['cost']['confirmed']]));
    }

    #[Test]
    public function anUnpricedDishLeavesItsCourseWithNoAverageAndItsGuestsOut(): void
    {
        $this->menu();
        $stew = self::em()->getRepository(MenuDishVariant::class)->findOneBy(['name' => 'Large']) ?? self::fail('no variant');
        $stew->setCostMinor(null);
        self::em()->flush();
        $this->coming([['fullName' => 'Chidi Okonkwo']]);

        $menu = Type\mixed_dict()->coerce($this->budget()['menu']);
        $main = Type\vec(Type\mixed_dict())->coerce($menu['courses'])[1];

        self::assertSame([null, ['Rice and stew']], [$main['average'], $main['missing']]);
        self::assertSame(['guests' => 2, 'subtotal' => null], $main['notChosen']);
        self::assertSame([['id' => $main['id'], 'name' => 'Main', 'guests' => 2, 'noneForEveryone' => false]], Type\mixed_dict()->coerce($menu['notCounted'])['courses']);
        self::assertSame('20.00', $menu['confirmed']);

        $plate = self::em()->getRepository(MenuDishVariant::class)->findOneBy(['name' => 'Plate']) ?? self::fail('no variant');
        $plate->setCostMinor(null);
        self::em()->flush();

        $main = Type\vec(Type\mixed_dict())->coerce(Type\mixed_dict()->coerce($this->budget()['menu'])['courses'])[1];
        self::assertSame(['Rice and stew'], $main['missing']);
    }

    #[Test]
    public function aSecondMenuLineIsRefusedAndAnUndoIsRefusedOnceAnotherHoldsTheMenu(): void
    {
        $taken = self::service(TranslatorInterface::class)->trans('validation.budget_menu_line_taken', [], null, 'en');
        $first = $this->add(self::MENU_LINE);

        $this->as('POST', $this->lines(), [...self::MENU_LINE, 'label' => 'Canapés']);
        self::assertSame(422, $this->statusCode());
        self::assertSame($taken, $this->violation('basis'));

        $venue = $this->add(['label' => 'Venue', 'category' => 'venue', 'basis' => 'fixed', 'amount' => '100', 'currency' => 'NGN']);
        $this->as('PUT', $this->lines($venue['id']), [...self::MENU_LINE, 'label' => 'Venue']);
        self::assertSame(422, $this->statusCode());
        self::assertSame($taken, $this->violation('basis'));

        $this->as('DELETE', $this->lines($first['id']));
        self::assertSame(204, $this->statusCode(), Json\encode($this->last()));
        $this->add([...self::MENU_LINE, 'label' => 'Canapés']);

        $this->as('DELETE', $this->lines($first['id']) . '/removal');
        self::assertSame(422, $this->statusCode());
        self::assertSame($taken, $this->violation('basis'));
    }

    #[Test]
    public function aMenuLineTakesNoRate(): void
    {
        $this->as('POST', $this->lines(), [...self::MENU_LINE, 'rate' => '48', 'currency' => 'NGN']);

        self::assertSame(422, $this->statusCode());
        self::assertSame(self::service(TranslatorInterface::class)->trans('validation.budget_menu_line_unpriced', [], null, 'en'), $this->violation('rate'));
    }

    #[Test]
    public function budgetReadAloneReadsTheLineAndHowItIsCostedWithoutGuestsRead(): void
    {
        $this->menu();
        $this->coming([['fullName' => 'Chidi Okonkwo']]);
        $this->add(self::MENU_LINE);
        self::service(WithholdingMembershipDirectory::class)->withhold(Permission::GuestsRead);

        $budget = $this->budget();
        $menu = Type\mixed_dict()->coerce($budget['menu']);

        self::assertSame(['from_menu'], Vec\map(Type\vec(Type\mixed_dict())->coerce($budget['lines']), static fn (array $line): mixed => $line['basis']));
        self::assertSame(2, $menu['room']);
        self::assertFalse(Str\contains(Json\encode($menu), 'Chidi'));
    }

    #[Test]
    public function aWhatIfAddsGuestsAtEachCoursesAverageAndKnowsWhatItAdds(): void
    {
        $this->menu();
        $this->coming([]);
        $this->add(self::MENU_LINE);

        $this->as('POST', '/api/events/' . $this->eventId . '/budget/what-if', ['changes' => [['change' => 'guests', 'by' => 3]]]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $line = Type\vec(Type\mixed_dict())->coerce($this->last()['lines'] ?? null)[0];

        self::assertTrue($line['known']);
        self::assertSame(['from' => 1, 'to' => 4], Type\mixed_dict()->coerce($line['quantity'])['potential']);
        self::assertSame('175.00', Type\mixed_dict()->coerce(Type\mixed_dict()->coerce($line['cost'])['potential'])['delta']);
    }

    /** A starter guests are not asked about, one Full bowl at 10.00 for everyone; mains at 42.00, 48.00, and a stew whose Everyone variants are 50.00 and 60.00 beside a Kids plate at 20.00. */
    private function menu(): void
    {
        $event = self::em()->find(Event::class, Uuid::fromString($this->eventId)) ?? self::fail('no event');
        $starter = new MenuCourse($event, 'Starter', null, 0);
        $starter->setGuestsChoose(false);
        $soup = new MenuDish($starter, null, 'Pepper soup', null, [], [], 0);
        $fullBowl = new MenuDishVariant($soup, 'Full bowl', false, [], [], 1000, 0);
        $this->main = new MenuCourse($event, 'Main', null, 1);
        $this->main->setSkippable(true);
        $this->jollof = new MenuDish($this->main, null, 'Jollof rice', null, [], [], 0);
        $this->jollof->setCostMinor(4200);
        $egusi = new MenuDish($this->main, null, 'Pounded yam and egusi', null, [], [], 1);
        $egusi->setCostMinor(4800);
        $stew = new MenuDish($this->main, null, 'Rice and stew', null, [], [], 2);
        $plate = new MenuDishVariant($stew, 'Plate', false, [], [], 5000, 0);
        $large = new MenuDishVariant($stew, 'Large', false, [], [], 6000, 1);
        $kids = new MenuDishVariant($stew, 'Kids plate', true, [], [], 2000, 2);

        foreach ([$starter, $soup, $fullBowl, $this->main, $this->jollof, $egusi, $stew, $plate, $large, $kids] as $row) {
            self::em()->persist($row);
        }

        self::em()->flush();
    }

    /** @return array<string, mixed> */
    private function budget(): array
    {
        $this->as('GET', '/api/events/' . $this->eventId . '/budget');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $this->last();
    }

    /**
     * @param array<string, string> $body
     *
     * @return array{id: string, rate: ?string, amount: ?string, quantity: array<array-key, mixed>, ...}
     */
    private function add(array $body): array
    {
        $this->as('POST', $this->lines(), $body);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return Type\shape(['id' => Type\string(), 'rate' => Type\nullable(Type\string()), 'amount' => Type\nullable(Type\string()), 'quantity' => Type\mixed_dict()], true)->coerce($this->last()['line'] ?? null);
    }

    private function lines(?string $id = null): string
    {
        return '/api/events/' . $this->eventId . '/budget/lines' . (null === $id ? '' : '/' . $id);
    }

    private function violation(string $path): ?string
    {
        $violations = Type\vec(Type\mixed_dict())->coerce($this->last()['violations'] ?? []);
        $found = Iter\search($violations, static fn (array $one): bool => $path === ($one['propertyPath'] ?? null));

        return null === $found ? null : Type\string()->coerce($found['message'] ?? null);
    }

    /** @param list<array{fullName: ?string}> $companions */
    private function coming(array $companions): string
    {
        $guests = '/api/events/' . $this->eventId . '/guests';
        $this->as('POST', $guests, ['fullName' => 'Bisi Adewale', 'companions' => Vec\map($companions, static fn (array $one): array => ['fullName' => $one['fullName']])]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $guestId = Type\shape(['id' => Type\string()], true)->coerce($this->last()['guest'] ?? null)['id'];
        $this->as('GET', $guests . '/' . $guestId . '/link');
        $token = Str\after(Type\string()->coerce($this->last()['url'] ?? null), '/i/') ?? self::fail('no token');
        $this->anonymous('/api/guest-links/page', ['token' => $token]);
        $listed = Type\vec(Type\shape(['id' => Type\string()], true))->coerce(Type\mixed_dict()->coerce($this->last()['guest'] ?? null)['companions'] ?? []);
        $this->anonymous('/api/guest-links/reply', [
            'token' => $token,
            'answer' => 'coming',
            'needs' => ['allergies' => []],
            'companions' => Vec\map_with_key($listed, static fn (int $at, array $companion): array => ['id' => $companion['id'], ...(null === ($companions[$at]['fullName'] ?? null) ? [] : ['fullName' => $companions[$at]['fullName']]), 'coming' => true]),
        ]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $token;
    }

    private function personId(string $name): string
    {
        return Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT id FROM guests WHERE full_name = :name', ['name' => $name]));
    }

    /** @param array<string, mixed> $body */
    private function anonymous(string $path, #[SensitiveParameter] array $body): void
    {
        $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode($body));
    }

    private function live(Organisation $organisation): string
    {
        $this->as('POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', ['name' => "Amara & Tobi's wedding", 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $id = Type\shape(['id' => Type\string()], true)->coerce($this->last()['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as('POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    /** @param array<string, mixed>|null $body */
    private function as(string $method, string $path, ?array $body = null): void
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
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
