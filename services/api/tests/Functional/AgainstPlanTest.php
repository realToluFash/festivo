<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\CataloguePart;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Repository\CatalogueVersionRepository;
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
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

final class AgainstPlanTest extends ApiTestCase
{
    use ClockSensitiveTrait;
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
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:00Z'));
        $this->owner = $this->account('owner@bloom.events', 'Harriet Cole');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Bloom Events', 'GB', 'Europe/London');
        self::em()->flush();
        $this->eventId = $this->newEvent();
    }

    #[Test]
    public function anEventWithNoCostAndNoQuoteHasNoRowAndFiguresOfNothing(): void
    {
        self::assertSame([
            'currency' => 'GBP',
            'entitled' => true,
            'planned' => '0.00',
            'staffPayExcluded' => false,
            'committed' => '0.00',
            'paid' => '0.00',
            'outstanding' => '0.00',
            'notPriced' => 0,
            'payments' => ['paid' => 0, 'outstanding' => 0],
            'categories' => [],
            'across' => [],
            'after' => null,
        ], $this->read());
    }

    #[Test]
    public function eachQuoteSitsInTheOneCategoryItsLinesAreInOrIsARowOfItsOwnAndTheRowsAddUpToTheEvent(): void
    {
        $this->seed();
        $read = $this->read();

        self::assertSame(['3350.00', '4650.00', '1700.00', '2200.00', 2, ['paid' => 3, 'outstanding' => 2]], [$read['planned'], $read['committed'], $read['paid'], $read['outstanding'], $read['notPriced'], $read['payments']]);
        self::assertSame(
            [
                ['catering', '150.00', '0.00', '0.00', '0.00', 0, [], ['Cake']],
                ['venue', '2000.00', '1900.00', '900.00', '1000.00', 0, ['The Landmark'], []],
                ['flowers', '400.00', '450.00', '500.00', '0.00', 1, ['Bloom & Co'], ['Aisle arch']],
            ],
            Vec\map(self::categories($read), static fn (array $row): array => [
                $row['category'],
                $row['planned'],
                $row['committed'],
                $row['paid'],
                $row['outstanding'],
                $row['notPriced'],
                Vec\map($row['quotes'], static fn (array $quote): string => $quote['vendor']['name']),
                Vec\map($row['lines'], static fn (array $line): string => $line['label']),
            ]),
        );
        self::assertSame(
            [
                ['Glow Lighting', [], null, '300.00', '300.00', '0.00', 0, []],
                ['Savour Kitchen', ['catering', 'staffing', 'hire'], '800.00', '2000.00', '0.00', '1200.00', 1, ['Food', 'Waiting staff', 'Linen']],
            ],
            Vec\map(self::quotes($read['across']), static fn (array $quote): array => [
                $quote['vendor']['name'],
                $quote['categories'],
                $quote['planned'],
                $quote['committed'],
                $quote['paid'],
                $quote['outstanding'],
                $quote['notPriced'],
                Vec\map($quote['lines'], static fn (array $line): string => $line['label']),
            ]),
        );

        $budget = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/budget');
        self::assertSame([$budget['confirmed'] ?? null, $budget['notPriced'] ?? null], [$read['planned'], $read['notPriced']]);
    }

    #[Test]
    public function aQuoteHasAVarianceOnlyWhereItCoversALineAndEveryOneIsPriced(): void
    {
        $this->seed();
        $read = $this->read();
        $byVendor = [];
        foreach ([...Vec\flat_map(self::categories($read), static fn (array $row): array => $row['quotes']), ...self::quotes($read['across'])] as $quote) {
            $byVendor[$quote['vendor']['name']] = $quote['variance'];
        }

        self::assertSame([
            'The Landmark' => ['amount' => '-100.00', 'percent' => '-5.0'],
            'Bloom & Co' => ['amount' => '50.00', 'percent' => '12.5'],
            'Glow Lighting' => null,
            'Savour Kitchen' => null,
        ], $byVendor);
    }

    #[Test]
    public function aQuoteOverEveryLinePricedAtAPlanOfNothingHasTheAmountAloneWithNoPercent(): void
    {
        $drinks = $this->line('Drinks', 'catering', 'per_head', rate: '25');
        $this->quote($this->vendor('Chapman House', 'catering'), '820', [$drinks]);

        $quote = self::quotes(self::categories($this->read())[0]['quotes'])[0];

        self::assertSame(['0.00', '820.00', ['amount' => '820.00', 'percent' => null]], [$quote['planned'], $quote['committed'], $quote['variance']]);
    }

    #[Test]
    public function eachCostKeepsItsRateItsQuantityAndWhereItComesFromBesideItsPlannedFigure(): void
    {
        $this->seed();
        $food = Type\shape(['label' => Type\string(), 'category' => Type\string(), 'basis' => Type\string(), 'rate' => Type\string(), 'quantity' => Type\mixed(), 'planned' => Type\string(), 'notPriced' => Type\bool()], true)->coerce(self::quotes($this->read()['across'])[1]['lines'][0]);

        self::assertSame(['Food', 'catering', 'per_head', '50.00', ['count' => 10, 'source' => 'accepted', 'reason' => null], '500.00', false], [$food['label'], $food['category'], $food['basis'], $food['rate'], $food['quantity'], $food['planned'], $food['notPriced']]);
    }

    #[Test]
    public function withoutVendorsOnThePlanTheRangeCostPerHeadAndLinesAreReturnedAndNoComparisonFigure(): void
    {
        $this->seed();
        $this->dropVendorsFromThePlan();
        $read = $this->read();
        $lines = Type\vec(Type\shape(['label' => Type\string(), 'quantity' => Type\mixed(), 'notPriced' => Type\bool()], true))->coerce($read['lines'] ?? null);

        self::assertSame(['currency', 'entitled', 'confirmed', 'potential', 'perHead', 'notPriced', 'staffPayExcluded', 'lines'], Vec\keys($read));
        self::assertSame(
            [false, '3350.00', '3350.00', ['confirmed' => ['amount' => '335.00', 'heads' => 10], 'potential' => ['amount' => '335.00', 'heads' => 10]], 2],
            [$read['entitled'], $read['confirmed'], $read['potential'], $read['perHead'], $read['notPriced']],
        );
        self::assertSame(
            ['Food' => [['count' => 10, 'source' => 'accepted', 'reason' => null], false], 'Aisle arch' => [['count' => 1, 'source' => 'fixed', 'reason' => null], true]],
            Dict\pull(Vec\filter($lines, static fn (array $line): bool => Iter\contains(['Food', 'Aisle arch'], $line['label'])), static fn (array $line): array => [$line['quantity'], $line['notPriced']], static fn (array $line): string => $line['label']),
        );
    }

    #[Test]
    public function afterTheEventWhatWasPaidToVendorsIsDividedByThoseWhoCameAndThoseWhoSaidYes(): void
    {
        $this->seed();
        self::em()->getConnection()->executeStatement('UPDATE guests SET arrived_at = :at WHERE event_id = :event AND id IN (SELECT id FROM guests WHERE event_id = :event ORDER BY id LIMIT 8)', ['at' => '2027-06-12 15:00:00', 'event' => $this->eventId]);
        self::em()->clear();
        self::mockTime(new DateTimeImmutable('2027-06-14T10:00:00Z'));

        self::assertSame(
            ['paid' => '1700.00', 'attended' => 8, 'accepted' => 10, 'perHead' => ['attended' => '212.50', 'accepted' => '170.00', 'planned' => '335.00']],
            $this->read()['after'],
        );
    }

    #[Test]
    public function afterTheEventWithNobodyCheckedInAndNobodyWhoSaidYesNoFigurePerHeadIsMadeUp(): void
    {
        $this->live();
        $glow = $this->quote($this->vendor('Glow Lighting', 'other'), '300', []);
        $this->paid($this->payment($glow, '300'), '300');
        self::mockTime(new DateTimeImmutable('2027-06-14T10:00:00Z'));

        self::assertSame(
            ['paid' => '300.00', 'attended' => 0, 'accepted' => 0, 'perHead' => ['attended' => null, 'accepted' => null, 'planned' => null]],
            $this->read()['after'],
        );
    }

    #[Test]
    public function readingChangesNothing(): void
    {
        $this->seed();
        $before = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/budget/quotes');
        $this->read();

        self::assertSame($before, $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/budget/quotes'));
    }

    /** @return iterable<string, array{SeededRole, ?EventRole}> */
    public static function holders(): iterable
    {
        yield 'an admin' => [SeededRole::Admin, null];
        yield "the event's lead" => [SeededRole::Member, EventRole::Lead];
    }

    #[Test]
    #[DataProvider('holders')]
    public function adminsAndTheEventLeadReadIt(SeededRole $role, ?EventRole $on): void
    {
        $this->as($this->member('holder@bloom.events', 'Priya Shah', $role, $on), 'GET', $this->path());

        self::assertSame(200, $this->statusCode());
    }

    /** @return iterable<string, array{EventRole}> */
    public static function withoutTheBudget(): iterable
    {
        yield 'can edit' => [EventRole::CanEdit];
        yield 'can view' => [EventRole::CanView];
        yield 'can check guests in' => [EventRole::CanCheckIn];
    }

    #[Test]
    #[DataProvider('withoutTheBudget')]
    public function someoneOnTheEventWithoutTheBudgetIsRefused(EventRole $on): void
    {
        $this->as($this->member('member@bloom.events', 'Sam Reid', SeededRole::Member, $on), 'GET', $this->path());

        self::assertSame(403, $this->statusCode());
        self::assertSame(ErrorCode::PermissionRequired->type(), $this->last()['type'] ?? null);
    }

    #[Test]
    public function aMemberWithNoRoleOnTheEventAnotherOrganisationAndAMissingEventAreAllNotFound(): void
    {
        $this->as($this->member('kemi@bloom.events', 'Kemi Ade', SeededRole::Member, null), 'GET', $this->path());
        self::assertSame(404, $this->statusCode());

        $stranger = $this->account('stranger@else.where', 'Stranger');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'GB', 'Europe/London');
        self::em()->flush();
        $this->as($stranger, 'GET', $this->path());
        self::assertSame(404, $this->statusCode());

        $this->as($this->owner, 'GET', '/api/events/' . Uuid::v7()->toRfc4122() . '/budget/against-plan');
        self::assertSame(404, $this->statusCode());
    }

    private function seed(): void
    {
        $this->live();
        foreach (Vec\range(1, 10) as $number) {
            $this->answer($this->guest('Guest ' . $number));
        }

        $food = $this->line('Food', 'catering', 'per_head', rate: '50');
        $staff = $this->line('Waiting staff', 'staffing', 'fixed', amount: '300');
        $linen = $this->line('Linen', 'hire', 'fixed', amount: '0');
        $venue = $this->line('Venue hire', 'venue', 'fixed', amount: '2000');
        $bouquets = $this->line('Bouquets', 'flowers', 'fixed', amount: '400');
        $this->line('Aisle arch', 'flowers', 'fixed', amount: '0');
        $this->line('Cake', 'catering', 'fixed', amount: '150');

        $landmark = $this->quote($this->vendor('The Landmark', 'venue'), '1900', [$venue]);
        $this->paid($this->payment($landmark, '900', 'Deposit'), '900');
        $this->payment($landmark, '1000', 'Balance', '2027-05-01');

        $bloom = $this->quote($this->vendor('Bloom & Co', 'flowers'), '450', [$bouquets]);
        $this->paid($this->payment($bloom, '450'), '500');

        $savour = $this->quote($this->vendor('Savour Kitchen', 'catering'), '2000', [$food, $staff, $linen]);
        $deposit = $this->payment($savour, '400', 'Deposit');
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/budget/payments/' . $deposit . '/cancellation', ['reason' => 'Agreed a single payment']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->payment($savour, '1200', 'Balance', '2027-05-01');

        $glow = $this->quote($this->vendor('Glow Lighting', 'other'), '300', []);
        $this->paid($this->payment($glow, '300'), '300');
    }

    /**
     * @param array<string, mixed> $read
     *
     * @return list<array{category: string, planned: string, committed: string, paid: string, outstanding: string, notPriced: int, quotes: list<array<string, mixed>>, lines: list<array{label: string, ...}>}>
     */
    private static function categories(array $read): array
    {
        return Type\vec(Type\shape([
            'category' => Type\string(),
            'planned' => Type\string(),
            'committed' => Type\string(),
            'paid' => Type\string(),
            'outstanding' => Type\string(),
            'notPriced' => Type\int(),
            'quotes' => Type\vec(Type\dict(Type\string(), Type\mixed())),
            'lines' => Type\vec(Type\shape(['label' => Type\string()], true)),
        ]))->coerce($read['categories'] ?? null);
    }

    /** @return list<array{vendor: array{name: string, ...}, categories: list<string>, planned: ?string, committed: string, paid: string, outstanding: string, notPriced: int, variance: mixed, lines: list<array{label: string, ...}>, ...}> */
    private static function quotes(mixed $raw): array
    {
        return Type\vec(Type\shape([
            'vendor' => Type\shape(['name' => Type\string()], true),
            'categories' => Type\vec(Type\string()),
            'planned' => Type\nullable(Type\string()),
            'committed' => Type\string(),
            'paid' => Type\string(),
            'outstanding' => Type\string(),
            'notPriced' => Type\int(),
            'variance' => Type\mixed(),
            'lines' => Type\vec(Type\shape(['label' => Type\string()], true)),
        ], true))->coerce($raw);
    }

    /** @return array<string, mixed> */
    private function read(): array
    {
        $body = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return $body;
    }

    private function line(string $label, string $category, string $basis, ?string $rate = null, ?string $amount = null): string
    {
        $body = ['label' => $label, 'category' => $category, 'basis' => $basis, 'currency' => 'GBP', ...null === $rate ? [] : ['rate' => $rate], ...null === $amount ? [] : ['amount' => $amount]];
        $answer = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/budget/lines', $body);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['line' => Type\shape(['id' => Type\string()], true)], true)->coerce($answer)['line']['id'];
    }

    private function vendor(string $name, string $category): string
    {
        $answer = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/vendors', ['name' => $name, 'category' => $category]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['id' => Type\string()], true)->coerce($answer['vendor'] ?? null)['id'];
    }

    /** @param list<string> $lineIds */
    private function quote(string $vendorId, string $amount, array $lineIds): string
    {
        $answer = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/budget/quotes', ['vendorId' => $vendorId, 'covers' => 'Everything agreed', 'amount' => $amount, 'currency' => 'GBP', 'quotedOn' => '2027-02-20', 'lineIds' => $lineIds]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['quote' => Type\shape(['id' => Type\string()], true)], true)->coerce($answer)['quote']['id'];
    }

    private function payment(string $quoteId, string $amount, string $description = 'Deposit', string $dueOn = '2027-03-10'): string
    {
        $answer = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/budget/quotes/' . $quoteId . '/payments', ['description' => $description, 'amount' => $amount, 'currency' => 'GBP', 'dueOn' => $dueOn]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));
        $payments = Type\shape(['quote' => Type\shape(['payments' => Type\vec(Type\shape(['id' => Type\string(), 'description' => Type\string()], true))], true)], true)->coerce($answer)['quote']['payments'];

        return Vec\filter($payments, static fn (array $one): bool => $description === $one['description'])[0]['id'] ?? self::fail('no payment');
    }

    private function paid(string $paymentId, string $amount): void
    {
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/budget/payments/' . $paymentId . '/paid', ['amount' => $amount, 'currency' => 'GBP', 'paidOn' => '2027-03-01']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function dropVendorsFromThePlan(): void
    {
        $first = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-10-19') ?? self::fail('no catalogue');
        $terms = Type\dict(Type\string(), Type\dict(Type\string(), Type\mixed()))->coerce($first->getTerms());
        $terms['free']['features'] = Vec\values(Vec\filter(Type\vec(Type\string())->coerce($terms['free']['features']), static fn (string $feature): bool => 'vendors' !== $feature));
        $keeper = self::service(CatalogueKeeper::class);
        $version = $keeper->publish(CataloguePart::Plans, '2027-03-01', $terms, 'Vendors off Free, for a test', 'Ada at Soirely');
        $keeper->moveSubscribers($version, null, 'A downgrade, for a test', 'Ada at Soirely');
        self::em()->clear();
    }

    private function live(): void
    {
        self::em()->getConnection()->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Ada and Obi"]', 'id' => $this->eventId]);
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function guest(string $name): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'companions' => []]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    private function answer(string $guest): void
    {
        $body = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/guests/' . $guest . '/link');
        self::assertSame(200, $this->statusCode(), Json\encode($body));
        $this->reply(Str\after(Type\string()->coerce($body['url'] ?? null), '/i/') ?? self::fail('no token'));
    }

    private function reply(#[SensitiveParameter] string $token): void
    {
        $this->client->request('POST', '/api/guest-links/reply', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode(['token' => $token, 'answer' => 'coming']));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function newEvent(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Summer wedding',
            'type' => 'wedding',
            'startsAt' => '2027-06-12T14:00',
            'endsAt' => '2027-06-13T01:00',
            'timeZone' => 'Europe/London',
            'currency' => 'GBP',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function path(): string
    {
        return '/api/events/' . $this->eventId . '/budget/against-plan';
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, string $name, SeededRole $seeded, ?EventRole $on): User
    {
        $user = $this->account($address, $name);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => $seeded]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        if (null !== $on) {
            self::onEvent($user, $this->eventId, $on);
        }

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
