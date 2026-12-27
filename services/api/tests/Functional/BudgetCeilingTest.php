<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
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
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use stdClass;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

final class BudgetCeilingTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array CATERING = ['label' => 'Catering', 'category' => 'catering', 'basis' => 'per_head', 'rate' => '50', 'currency' => 'GBP'];

    private const array VENUE = ['label' => 'Venue hire', 'category' => 'venue', 'basis' => 'fixed', 'amount' => '18000', 'currency' => 'GBP'];

    private const array FLOWERS = ['label' => 'Flowers', 'category' => 'flowers', 'basis' => 'fixed', 'amount' => '1500', 'currency' => 'GBP'];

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
        $this->eventId = $this->newEvent('GBP');
    }

    #[Test]
    public function anEventWithNoCeilingReadsAsBefore(): void
    {
        $this->add(self::VENUE);

        self::assertSame(['whole' => null, 'categories' => []], $this->budget()['ceiling'] ?? null);
    }

    #[Test]
    public function eachCeilingCarriesItsStateAndTheTotalsItIsHeldAgainst(): void
    {
        $this->add(self::VENUE);
        $this->add(self::FLOWERS);

        $ceiling = $this->set(['whole' => '20000', 'categories' => ['flowers' => '1500.00', 'venue' => '25000', 'hire' => '0', 'music' => '']]);

        self::assertSame([
            'whole' => ['amount' => '20000.00', 'state' => 'close', 'confirmed' => '19500.00', 'potential' => '19500.00'],
            'categories' => [
                ['category' => 'venue', 'amount' => '25000.00', 'state' => 'within', 'confirmed' => '18000.00', 'potential' => '18000.00'],
                ['category' => 'flowers', 'amount' => '1500.00', 'state' => 'close', 'confirmed' => '1500.00', 'potential' => '1500.00'],
                ['category' => 'hire', 'amount' => '0.00', 'state' => 'close', 'confirmed' => '0.00', 'potential' => '0.00'],
            ],
        ], $ceiling);
        self::assertSame($ceiling, $this->budget()['ceiling'] ?? null);
    }

    #[Test]
    public function aStateMovesAsItsTotalsMove(): void
    {
        $this->set(['whole' => '18500', 'categories' => ['catering' => '400']]);
        $this->add(self::VENUE);
        $this->live();
        $this->answer($this->guest('Adaeze'), 'coming');
        $this->answer($this->guest('Bisi'), 'maybe');
        $this->add(self::CATERING);

        $ceiling = $this->budget()['ceiling'] ?? null;

        self::assertSame(['amount' => '18500.00', 'state' => 'close', 'confirmed' => '18050.00', 'potential' => '18100.00'], Type\shape(['whole' => Type\mixed()], true)->coerce($ceiling)['whole']);
        $this->add(['label' => 'Wine', 'category' => 'catering', 'basis' => 'per_head', 'rate' => '350', 'currency' => 'GBP']);
        $ceiling = Type\shape(['whole' => Type\shape(['state' => Type\string()], true), 'categories' => Type\vec(Type\shape(['state' => Type\string()], true))], true)->coerce($this->budget()['ceiling'] ?? null);
        self::assertSame(['over_if_all_come', 'over_if_all_come'], [$ceiling['whole']['state'], $ceiling['categories'][0]['state']]);
        $this->add(['label' => 'Champagne', 'category' => 'catering', 'basis' => 'fixed', 'amount' => '1000', 'currency' => 'GBP']);
        $ceiling = Type\shape(['whole' => Type\shape(['state' => Type\string()], true), 'categories' => Type\vec(Type\shape(['state' => Type\string()], true))], true)->coerce($this->budget()['ceiling'] ?? null);
        self::assertSame(['over', 'over'], [$ceiling['whole']['state'], $ceiling['categories'][0]['state']]);
    }

    #[Test]
    public function clearingTheWholeEventKeepsTheCategoriesAndClearingEveryFieldRemovesThemAll(): void
    {
        $this->set(['whole' => '20000', 'categories' => ['flowers' => '1500']]);

        self::assertNull($this->set(['whole' => null, 'categories' => ['flowers' => '1500']])['whole']);
        self::assertSame(['whole' => null, 'categories' => []], $this->set([]));
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT count(*) FROM budget_ceilings')));
    }

    #[Test]
    public function aCeilingIsPublishedToTheBudgetsReaders(): void
    {
        $this->set(['whole' => '20000']);

        $update = self::service(RecordingHub::class)->lastOn('events/' . $this->eventId . '/budget') ?? self::fail('nothing published');
        self::assertTrue($update->isPrivate());
    }

    #[Test]
    public function aCeilingHoldsTheEventsCurrencyUntilEveryOneIsCleared(): void
    {
        $this->set(['categories' => ['flowers' => '0']]);

        self::assertSame(409, $this->changeCurrency('EUR'));
        self::assertSame(ErrorCode::EventCurrencyInUse->type(), $this->last()['type'] ?? null);
        self::assertSame('GBP', $this->budget()['currency'] ?? null);

        $this->set([]);

        self::assertSame(200, $this->changeCurrency('EUR'));
        self::assertSame('EUR', $this->budget()['currency'] ?? null);
    }

    #[Test]
    public function aCostLineStillHoldsTheCurrencyOnceTheCeilingsAreCleared(): void
    {
        $this->add(self::VENUE);
        $this->set(['whole' => '20000']);
        $this->set([]);

        self::assertSame(409, $this->changeCurrency('EUR'));
    }

    /** @return iterable<string, array{string, string, string, string}> */
    public static function refusals(): iterable
    {
        yield 'below 0' => ['GBP', '-5', 'whole', 'The ceiling cannot be below 0. Enter 0 or more.'];
        yield 'another currency\'s symbol' => ['GBP', '€4000', 'categories.flowers', 'Enter the ceiling in GBP, the currency this event uses.'];
        yield 'another currency\'s code' => ['GBP', '4000 EUR', 'whole', 'Enter the ceiling in GBP, the currency this event uses.'];
        yield 'not a number' => ['GBP', 'lots', 'whole', 'Enter the ceiling as a number, like 20,000.50.'];
        yield 'three decimals in pounds' => ['GBP', '20000.505', 'whole', 'That has too many decimal places for this event’s currency. Enter the ceiling like 20,000.50.'];
        yield 'any decimal in yen' => ['JPY', '20000.5', 'whole', 'That has too many decimal places for this event’s currency. Enter the ceiling like 20,000.'];
        yield 'four decimals in dinars' => ['KWD', '20000.5005', 'whole', 'That has too many decimal places for this event’s currency. Enter the ceiling like 20,000.500.'];
    }

    #[Test]
    #[DataProvider('refusals')]
    public function aWrongAmountIsRefusedOnItsFieldAndNothingIsStored(string $currency, string $typed, string $field, string $message): void
    {
        $this->eventId = $this->newEvent($currency);
        $body = 'whole' === $field ? ['whole' => $typed, 'categories' => ['venue' => '100']] : ['whole' => '100', 'categories' => [Str\after($field, 'categories.') ?? '' => $typed]];

        $this->as($this->owner, 'PUT', $this->ceiling(), $body);

        self::assertSame(422, $this->statusCode());
        self::assertSame(ErrorCode::ValidationFailed->type(), $this->last()['type'] ?? null);
        self::assertSame([[$field, $message]], $this->violations());
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT count(*) FROM budget_ceilings')));
    }

    #[Test]
    public function theEventsOwnSymbolIsRead(): void
    {
        self::assertSame('4000.00', Type\shape(['whole' => Type\shape(['amount' => Type\string()], true)], true)->coerce($this->set(['whole' => '£4000']))['whole']['amount']);
    }

    #[Test]
    public function aCategoryOutsideTheNineIsRefusedNamingItAndNothingIsStored(): void
    {
        $this->as($this->owner, 'PUT', $this->ceiling(), ['whole' => '100', 'categories' => ['cake' => '50', 'flowers' => '10']]);

        self::assertSame(422, $this->statusCode());
        self::assertSame(['categories.cake'], Vec\map($this->violations(), static fn (array $one): string => $one[0]));
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT count(*) FROM budget_ceilings')));
    }

    #[Test]
    public function theWhatIfNamesTheCeilingAChangeTakesItOver(): void
    {
        $this->live();
        foreach (Vec\range(1, 10) as $number) {
            $this->answer($this->guest('Guest ' . $number), 'coming');
        }
        $this->add(self::CATERING);
        $this->set(['whole' => '600', 'categories' => ['catering' => '520']]);

        self::assertSame(['category' => null, 'figure' => 'if_all_come', 'total' => '650.00', 'ceiling' => '600.00'], $this->whatIf(3)['ceiling'] ?? null);
        self::assertSame(['category' => 'catering', 'figure' => 'if_all_come', 'total' => '550.00', 'ceiling' => '520.00'], $this->whatIf(1)['ceiling'] ?? null);
        self::assertNull($this->whatIf(0)['ceiling'] ?? null);
    }

    #[Test]
    public function aChangeThatLowersATotalNamesNoCeilingEvenWhileOver(): void
    {
        $this->add(self::VENUE);
        $this->set(['whole' => '100']);

        $answer = $this->as($this->owner, 'POST', $this->path() . '/what-if', ['changes' => [['change' => 'days', 'by' => 0]]]);

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertNull($answer['ceiling'] ?? null);
    }

    /** @return iterable<string, array{SeededRole, ?EventRole}> */
    public static function holders(): iterable
    {
        yield 'an admin of the organisation' => [SeededRole::Admin, null];
        yield 'the event lead' => [SeededRole::Member, EventRole::Lead];
    }

    #[Test]
    #[DataProvider('holders')]
    public function adminsAndTheEventLeadSetIt(SeededRole $role, ?EventRole $on): void
    {
        $this->as($this->member('holder@bloom.events', 'Priya Shah', $role, $on), 'PUT', $this->ceiling(), ['whole' => '100']);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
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
    public function someoneOnTheEventWithoutTheBudgetIsRefusedAndChangesNothing(EventRole $on): void
    {
        $this->set(['whole' => '100']);
        $member = $this->member('member@bloom.events', 'Sam Reid', SeededRole::Member, $on);

        foreach ([['PUT', $this->ceiling(), []], ['GET', $this->path(), null]] as [$method, $path, $body]) {
            $this->as($member, $method, $path, $body);
            self::assertSame(403, $this->statusCode(), $method);
            self::assertSame(ErrorCode::PermissionRequired->type(), $this->last()['type'] ?? null);
        }

        self::assertNotNull($this->budget()['ceiling']['whole'] ?? null);
    }

    #[Test]
    public function aMemberWithNoRoleOnTheEventAnotherOrganisationAndAMissingEventAreAllNotFound(): void
    {
        $this->as($this->member('kemi@bloom.events', 'Kemi Ade', SeededRole::Member, null), 'PUT', $this->ceiling(), ['whole' => '100']);
        self::assertSame(404, $this->statusCode());

        $stranger = $this->account('stranger@else.where', 'Stranger');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'GB', 'Europe/London');
        self::em()->flush();
        $this->as($stranger, 'PUT', $this->ceiling(), ['whole' => '100']);
        self::assertSame(404, $this->statusCode());

        $this->as($this->owner, 'PUT', '/api/events/' . Uuid::v7()->toRfc4122() . '/budget/ceiling', ['whole' => '100']);
        self::assertSame(404, $this->statusCode());
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT count(*) FROM budget_ceilings')));
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function set(array $body): array
    {
        $answer = $this->as($this->owner, 'PUT', $this->ceiling(), [] === $body ? new stdClass() : $body);
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        return Type\dict(Type\string(), Type\mixed())->coerce($answer['ceiling'] ?? null);
    }

    /** @return array<string, mixed> */
    private function budget(): array
    {
        $answer = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        return $answer;
    }

    /** @return array<string, mixed> */
    private function whatIf(int $guests): array
    {
        $answer = $this->as($this->owner, 'POST', $this->path() . '/what-if', ['changes' => 0 === $guests ? [] : [['change' => 'guests', 'by' => $guests]]]);
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        return $answer;
    }

    /** @return list<array{string, string}> */
    private function violations(): array
    {
        return Vec\map(
            Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($this->last()['violations'] ?? []),
            static fn (array $one): array => [$one['propertyPath'], $one['message']],
        );
    }

    private function changeCurrency(string $currency): int
    {
        $this->as($this->owner, 'GET', '/api/events/' . $this->eventId);
        $tag = (string) $this->client->getResponse()->headers->get('ETag');
        $this->as($this->owner, 'PATCH', '/api/events/' . $this->eventId, ['currency' => $currency], $tag);

        return $this->statusCode();
    }

    /** @param array<string, mixed> $body */
    private function add(array $body): string
    {
        $answer = $this->as($this->owner, 'POST', $this->lines(), $body);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['line' => Type\shape(['id' => Type\string()], true)], true)->coerce($answer)['line']['id'];
    }

    private function path(): string
    {
        return '/api/events/' . $this->eventId . '/budget';
    }

    private function ceiling(): string
    {
        return $this->path() . '/ceiling';
    }

    private function live(): void
    {
        self::em()->getConnection()->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Ada and Obi"]', 'id' => $this->eventId]);
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @param list<string> $companions */
    private function guest(string $name, array $companions = []): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', [
            'fullName' => $name,
            'companions' => Vec\map($companions, static fn (string $companion): array => ['fullName' => $companion]),
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    private function answer(string $guest, string $answer): void
    {
        $body = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/guests/' . $guest . '/link');
        self::assertSame(200, $this->statusCode(), Json\encode($body));
        $this->reply(Str\after(Type\string()->coerce($body['url'] ?? null), '/i/') ?? self::fail('no token'), $answer);
    }

    private function reply(#[SensitiveParameter] string $token, string $answer): void
    {
        $this->client->request('POST', '/api/guest-links/reply', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode(['token' => $token, 'answer' => $answer]));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function newEvent(string $currency): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Summer wedding',
            'type' => 'wedding',
            'startsAt' => '2027-06-12T14:00',
            'endsAt' => '2027-06-13T01:00',
            'timeZone' => 'Europe/London',
            'currency' => $currency,
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function lines(?string $id = null): string
    {
        return '/api/events/' . $this->eventId . '/budget/lines' . (null === $id ? '' : '/' . $id);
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
     * @param array<string, mixed>|stdClass|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, array|stdClass|null $body = null, ?string $ifMatch = null): array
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
