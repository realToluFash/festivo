<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Menu\MenuEditor;
use App\Domain\Menu\Model\DishCost;
use App\Domain\Menu\Model\DishDetails;
use App\Domain\Menu\Model\LastPrice;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Dish;
use App\Entity\Event;
use App\Entity\MenuDish;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Exception\ApiException;
use App\Tests\ApiTestCase;
use App\Tests\Double\WithholdingMembershipDirectory;
use App\Tests\Traits\OnboardsAccounts;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Regex;
use Psl\Type;
use Psl\Vec;
use Symfony\Bridge\Doctrine\Middleware\Debug\DebugDataHolder;
use Symfony\Component\Uid\Uuid;

/** A dish's Cost per cover on an event's menu (sc-100): held per event in its currency, filled from a same-currency Last price, and given to the library only when asked. */
final class DishCostTest extends ApiTestCase
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Ifeoma Nduka', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'GB', 'Europe/London');
        self::em()->flush();
        $this->eventId = $this->newEvent();
    }

    #[Test]
    public function aDishWithoutVariantsTakesACostPerCoverAndBlankIsUnpriced(): void
    {
        $dish = $this->onlyHere('Jollof rice');

        $this->edit($dish, self::gbp('16.00'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['amount' => '16.00', 'currency' => 'GBP'], $this->dish()['cost']);

        $this->edit($dish, []);
        self::assertSame(['amount' => '16.00', 'currency' => 'GBP'], $this->dish()['cost'], 'left out, it stays');

        $this->edit($dish, self::gbp('0'));
        self::assertSame(['amount' => '0.00', 'currency' => 'GBP'], $this->dish()['cost']);

        $this->edit($dish, ['cost' => null]);
        self::assertNull($this->dish()['cost']);
    }

    #[Test]
    public function aCostThatIsNotANumberIsRefusedOnItsField(): void
    {
        $dish = $this->onlyHere('Jollof rice');

        foreach (['16,5O', '-2', '12.505'] as $wrong) {
            $this->edit($dish, self::gbp($wrong));
            self::assertSame(422, $this->statusCode(), $wrong);
            self::assertSame('Enter the cost as a number, like 12.50.', $this->violation('cost'));
        }

        self::assertNull($this->dish()['cost']);
    }

    #[Test]
    public function aCostInAnotherCurrencyOrWithNoCodeIsRefusedAndNothingIsStored(): void
    {
        $dish = $this->onlyHere('Jollof rice');
        $this->addVariantsTo($this->onlyHere('Coconut rice'));
        $chicken = $this->variantOf('Coconut rice', 0);

        $this->edit($dish, ['cost' => ['amount' => '16.00', 'currency' => 'EUR']]);
        self::assertSame(422, $this->statusCode());
        self::assertSame('This event’s currency is now GBP. Check the cost and save again.', $this->violation('cost'));
        self::assertSame('GBP', $this->last()['currency'] ?? null);

        $this->edit($dish, ['cost' => '16.00']);
        self::assertSame(422, $this->statusCode());
        self::assertSame('Send the cost with its currency code.', $this->violation('cost'));

        $this->edit($dish, ['cost' => ['amount' => '16.00']]);
        self::assertSame(422, $this->statusCode());

        $this->as('PUT', $this->path('/variants/' . $chicken), [...self::sent('Chicken'), 'cost' => ['amount' => '9.00', 'currency' => 'EUR']]);
        self::assertSame(422, $this->statusCode());
        self::assertNotNull($this->violation('variants.0.cost'));

        $this->as('PUT', $this->path('/variants/' . $chicken), [...self::sent('Chicken'), 'cost' => '9.00']);
        self::assertSame(422, $this->statusCode());

        $this->as('POST', $this->path('/dishes/' . $this->onlyHere('Fried rice') . '/variants'), ['variants' => [[...self::sent('Beef'), 'cost' => '9.00'], self::sent('Goat')]]);
        self::assertSame(422, $this->statusCode());
        self::assertNotNull($this->violation('variants.0.cost'));

        self::assertNull($this->dishNamed('Jollof rice')['cost']);
        self::assertSame(200, $this->changeCurrency('EUR'), 'nothing was stored to hold it');
    }

    #[Test]
    public function aCostCheckedBeforeTheEventsCurrencyChangedIsRefusedUnderTheLock(): void
    {
        $dishId = $this->onlyHere('Jollof rice');
        self::assertSame(200, $this->changeCurrency('EUR'));
        $event = self::em()->find(Event::class, Uuid::fromString($this->eventId)) ?? self::fail('no event');
        $dish = self::em()->find(MenuDish::class, Uuid::fromString($dishId)) ?? self::fail('no dish');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');

        try {
            self::service(MenuEditor::class)->changeDish($event, $dish, new DishDetails('Jollof rice', null, [], [], null), null, $owner, cost: new DishCost(new LastPrice(1600, 'GBP'), false, 'GBP'));
            self::fail('a Cost checked in GBP was stored on an event now in EUR');
        } catch (ApiException $refused) {
            self::assertSame(422, $refused->getCode());
            self::assertSame('EUR', $refused->members['currency'] ?? null);
            self::assertSame('cost', $refused->violations[0]['propertyPath'] ?? null);
        }

        self::assertNull($this->dish()['cost']);
    }

    #[Test]
    public function aDishsCostHoldsTheEventsCurrencyUntilItIsCleared(): void
    {
        $dish = $this->onlyHere('Jollof rice');
        $this->edit($dish, self::gbp('0'));

        self::assertSame(409, $this->changeCurrency('EUR'));
        self::assertSame(ErrorCode::EventCurrencyInUse->type(), $this->last()['type'] ?? null);

        $this->edit($dish, ['cost' => null]);
        self::assertSame(200, $this->changeCurrency('EUR'));
    }

    #[Test]
    public function theCurrencyChangesAgainOnlyOnceBothADishsAndAVariantsCostAreCleared(): void
    {
        $dish = $this->onlyHere('Jollof rice');
        $this->edit($dish, self::gbp('16.00'));
        $this->addVariantsTo($this->onlyHere('Coconut rice'), self::gbp('9.00'));
        $chicken = $this->variantOf('Coconut rice', 0);

        $this->edit($dish, ['cost' => null]);
        self::assertSame(409, $this->changeCurrency('EUR'), 'the variant still holds it');

        $this->as('PUT', $this->path('/variants/' . $chicken), [...self::sent('Chicken'), 'cost' => null]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(200, $this->changeCurrency('EUR'));
    }

    #[Test]
    public function aLibraryDishArrivesWithItsLastPriceOnlyInTheEventsCurrency(): void
    {
        $this->fromLibrary($this->libraryDish('Beef suya skewers', 1400, 'GBP'));
        $this->fromLibrary($this->libraryDish('Coconut rice', 1850, 'EUR'));
        $this->fromLibrary($this->libraryDish('Fried plantain', null, null));

        $suya = $this->dishNamed('Beef suya skewers');
        self::assertSame(['amount' => '14.00', 'currency' => 'GBP'], $suya['cost']);
        self::assertTrue($suya['costFilled']);
        self::assertNull($suya['pricedIn']);

        $rice = $this->dishNamed('Coconut rice');
        self::assertNull($rice['cost']);
        self::assertFalse($rice['costFilled']);
        self::assertSame('EUR', $rice['pricedIn']);

        $plantain = $this->dishNamed('Fried plantain');
        self::assertNull($plantain['cost']);
        self::assertNull($plantain['pricedIn']);

        $this->edit(Type\string()->coerce($rice['id']), self::gbp('17.00'), 'Coconut rice');
        self::assertNull($this->dishNamed('Coconut rice')['pricedIn']);
        $this->edit(Type\string()->coerce($suya['id']), self::gbp('16.00'), 'Beef suya skewers');
        self::assertFalse($this->dishNamed('Beef suya skewers')['costFilled']);
    }

    #[Test]
    public function aNewDishsLastPriceGoesToTheLibraryAndItsCopyTakesIt(): void
    {
        $this->as('POST', $this->path('/courses/' . $this->course() . '/dishes'), [
            'name' => 'Pepper soup',
            'containsNone' => true,
            'lastPrice' => ['amount' => '11.00', 'currency' => 'GBP'],
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        self::assertSame(['amount' => '11.00', 'currency' => 'GBP'], $this->dishNamed('Pepper soup')['cost']);
        self::assertTrue($this->dishNamed('Pepper soup')['costFilled']);
    }

    #[Test]
    public function theLibraryTakesTheCostOnlyWhenTicked(): void
    {
        $library = $this->libraryDish('Beef suya skewers', 1400, 'GBP');
        $this->fromLibrary($library);
        $dish = Type\string()->coerce($this->dishNamed('Beef suya skewers')['id']);
        self::assertSame(['lastPrice' => ['amount' => '14.00', 'currency' => 'GBP']], $this->dishNamed('Beef suya skewers')['library']);

        $this->edit($dish, self::gbp('16.00'), 'Beef suya skewers');
        self::assertSame(1400, $this->lastPriceOf($library));

        $this->edit($dish, [...self::gbp('17.00'), 'toLibrary' => true], 'Beef suya skewers');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(1700, $this->lastPriceOf($library));
        self::assertSame(['amount' => '17.00', 'currency' => 'GBP'], $this->dishNamed('Beef suya skewers')['cost']);

        $this->edit($dish, ['cost' => null, 'toLibrary' => true], 'Beef suya skewers');
        self::assertSame(1700, $this->lastPriceOf($library), 'a cleared cost is never the library’s');
    }

    #[Test]
    public function anotherEventKeepsItsOwnCostAndALibraryEditMovesNone(): void
    {
        $library = $this->libraryDish('Beef suya skewers', 1400, 'GBP');
        $this->fromLibrary($library);
        $first = $this->eventId;
        $this->eventId = $this->newEvent();
        $this->fromLibrary($library);
        $dish = Type\string()->coerce($this->dishNamed('Beef suya skewers')['id']);

        $this->edit($dish, [...self::gbp('20.00'), 'toLibrary' => true], 'Beef suya skewers');
        self::assertSame(2000, $this->lastPriceOf($library));

        $this->as('PUT', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/dishes/' . $library->getId()->toRfc4122(), [
            'name' => 'Beef suya skewers',
            'allergens' => ['celery'],
            'lastPrice' => ['amount' => '30.00', 'currency' => 'GBP'],
        ]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::assertSame(['amount' => '20.00', 'currency' => 'GBP'], $this->dishNamed('Beef suya skewers')['cost']);
        $this->eventId = $first;
        self::assertSame(['amount' => '14.00', 'currency' => 'GBP'], $this->dishNamed('Beef suya skewers')['cost']);
    }

    #[Test]
    public function aPricedMenuOfSeveralLibraryDishesReadsNoMoreThanAMenuOfOne(): void
    {
        $this->fromLibrary($this->libraryDish('Beef suya skewers', 1400, 'GBP'));
        self::em()->clear();
        $this->courses();
        $one = $this->libraryReads();

        foreach (['Coconut rice', 'Fried plantain', 'Pepper soup', 'Moin moin'] as $name) {
            $this->fromLibrary($this->libraryDish($name, 1200, 'GBP'));
        }
        self::em()->clear();
        $this->courses();

        self::assertGreaterThan(0, $one, 'the query log is empty, so this proves nothing');
        self::assertSame($one, $this->libraryReads(), 'a query a library dish is back on the priced menu');
    }

    #[Test]
    public function anArchivedLibraryDishIsNotOfferedTheCost(): void
    {
        $library = $this->libraryDish('Beef suya skewers', 1400, 'GBP');
        $this->fromLibrary($library);
        $dish = Type\string()->coerce($this->dishNamed('Beef suya skewers')['id']);
        $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/dishes/' . $library->getId()->toRfc4122() . '/archive');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::assertNull($this->dishNamed('Beef suya skewers')['library']);
        $this->edit($dish, [...self::gbp('17.00'), 'toLibrary' => true], 'Beef suya skewers');
        self::assertSame(1400, $this->lastPriceOf($library));
    }

    #[Test]
    public function aDishWithVariantsHasNoCostOfItsOwn(): void
    {
        $dish = $this->onlyHere('Jollof rice');
        $this->edit($dish, self::gbp('16.00'));
        $this->addVariantsTo($dish);

        self::assertNull($this->dishNamed('Jollof rice')['cost']);
        $this->as('PUT', $this->path('/dishes/' . $dish), ['name' => 'Jollof rice', ...self::gbp('16.00')]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertNull($this->dishNamed('Jollof rice')['cost']);
    }

    #[Test]
    public function withoutBudgetReadNoCostIsReadAndOneSentIsRefused(): void
    {
        $dish = $this->onlyHere('Jollof rice');
        $this->edit($dish, self::gbp('16.00'));
        self::service(WithholdingMembershipDirectory::class)->withhold(Permission::BudgetRead);

        $read = $this->dishNamed('Jollof rice');
        foreach (['cost', 'pricedIn', 'costFilled', 'library'] as $key) {
            self::assertArrayNotHasKey($key, $read);
        }

        $this->edit($dish, self::gbp('18.00'));
        self::assertSame(403, $this->statusCode());
        $this->edit($dish, ['toLibrary' => true]);
        self::assertSame(403, $this->statusCode());

        $this->edit($dish, []);
        self::assertSame(200, $this->statusCode(), 'their edit keeps the cost');
    }

    /** @return array{cost: array{amount: string, currency: string}} */
    private static function gbp(string $amount): array
    {
        return ['cost' => ['amount' => $amount, 'currency' => 'GBP']];
    }

    /** @return array{name: string, for: 'everyone', containsNone: true} */
    private static function sent(string $name): array
    {
        return ['name' => $name, 'for' => 'everyone', 'containsNone' => true];
    }

    /** @param array<string, mixed> $more */
    private function edit(string $dishId, array $more, string $name = 'Jollof rice'): void
    {
        $this->as('PUT', $this->path('/dishes/' . $dishId), ['name' => $name, 'containsNone' => true, ...$more]);
    }

    /** @param array<string, mixed> $more on the first variant */
    private function addVariantsTo(string $dishId, array $more = []): void
    {
        $this->as('POST', $this->path('/dishes/' . $dishId . '/variants'), ['variants' => [[...self::sent('Chicken'), ...$more], self::sent('Fish')]]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
    }

    private function onlyHere(string $name): string
    {
        $this->as('POST', $this->path('/courses/' . $this->course() . '/dishes'), ['name' => $name, 'containsNone' => true, 'onlyForEvent' => true]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return Type\string()->coerce($this->last()['dishId'] ?? null);
    }

    private function fromLibrary(Dish $dish): void
    {
        $this->as('POST', $this->path('/courses/' . $this->course() . '/dishes'), ['libraryDishId' => $dish->getId()->toRfc4122()]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
    }

    private function libraryDish(string $name, ?int $minor, ?string $currency): Dish
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $dish = new Dish($organisation, $name, null, ['celery'], []);
        $dish->setLastPrice($minor, $currency);
        self::em()->persist($dish);
        self::em()->flush();

        return $dish;
    }

    /** Only the reads of the library's `dishes`: each dish's picks are still read one by one. */
    private function libraryReads(): int
    {
        $queries = Type\dict(Type\string(), Type\vec(Type\shape(['sql' => Type\string()], true)))->coerce(
            Type\instance_of(DebugDataHolder::class)->coerce(self::getContainer()->get('test.doctrine.debug_data_holder'))->getData(),
        );

        return Math\sum(Vec\map($queries, static fn (array $connection): int => Iter\count(Vec\filter($connection, static fn (array $query): bool => Regex\matches($query['sql'], '/\\bdishes\\b/')))));
    }

    private function lastPriceOf(Dish $dish): ?int
    {
        self::em()->clear();

        return (self::em()->find(Dish::class, $dish->getId()) ?? self::fail('no dish'))->getLastPriceMinor();
    }

    private function course(): string
    {
        $courses = $this->courses();

        if ([] !== $courses) {
            return Type\string()->coerce($courses[0]['id']);
        }

        $this->as('POST', $this->path('/courses'), ['name' => 'Main']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return Type\string()->coerce($this->last()['courseId'] ?? null);
    }

    /** @return list<array<string, mixed>> */
    private function courses(): array
    {
        $this->as('GET', $this->path());
        self::assertSame(200, $this->statusCode());

        return Type\shape(['courses' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce($this->last()['menu'] ?? null)['courses'];
    }

    /** @return array<string, mixed> */
    private function dishNamed(string $name): array
    {
        foreach ($this->courses() as $course) {
            foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($course['dishes']) as $dish) {
                if ($dish['name'] === $name) {
                    return $dish;
                }
            }
        }

        self::fail('no dish named ' . $name);
    }

    /** @return array<string, mixed> */
    private function dish(): array
    {
        return $this->dishNamed('Jollof rice');
    }

    private function variantOf(string $dish, int $at): string
    {
        $variants = Type\vec(Type\shape(['id' => Type\string()], true))->coerce($this->dishNamed($dish)['variants']);

        return Vec\map($variants, static fn (array $one): string => $one['id'])[$at] ?? self::fail('no variant');
    }

    private function newEvent(): string
    {
        $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2027-03-06T16:00',
            'endsAt' => '2027-03-07T02:00',
            'currency' => 'GBP',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return Type\shape(['id' => Type\string()], true)->coerce($this->last()['event'] ?? null)['id'];
    }

    private function changeCurrency(string $currency): int
    {
        $this->as('GET', '/api/events/' . $this->eventId);
        $tag = (string) $this->client->getResponse()->headers->get('ETag');
        $this->as('PATCH', '/api/events/' . $this->eventId, ['currency' => $currency], $tag);

        return $this->statusCode();
    }

    private function path(string $rest = ''): string
    {
        return '/api/events/' . $this->eventId . '/menu' . $rest;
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

    /** @param array<string, mixed>|null $body */
    private function as(string $method, string $path, ?array $body = null, ?string $ifMatch = null): void
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            ...(null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch]),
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
