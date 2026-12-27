<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Menu\MenuEditor;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Dish;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Permission;
use App\Tests\ApiTestCase;
use App\Tests\Double\WithholdingMembershipDirectory;
use App\Tests\Traits\OnboardsAccounts;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** Costs (sc-164045): every dish's and variant's Cost on an event's menu saved together, or none, and never the library's Last price. */
final class MenuCostsTest extends ApiTestCase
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
    public function everyCostSentIsSavedTogetherAndEachChangeIsAudited(): void
    {
        $soup = $this->onlyHere('Pepper soup');
        $rice = $this->onlyHere('Jollof rice');
        $this->addVariantsTo($rice);

        $this->save([
            self::row($soup, null, '9.50'),
            self::row($rice, $this->variantOf('Jollof rice', 0), '18.00'),
            self::row($rice, $this->variantOf('Jollof rice', 1), '0'),
        ]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::assertSame(['amount' => '9.50', 'currency' => 'GBP'], $this->dishNamed('Pepper soup')['cost']);
        self::assertSame([['amount' => '18.00', 'currency' => 'GBP'], ['amount' => '0.00', 'currency' => 'GBP']], $this->variantCosts('Jollof rice'));
        self::assertNull($this->dishNamed('Jollof rice')['cost']);

        self::assertSame(1, $this->audited(MenuEditor::DISH_CHANGED, $soup));
        self::assertSame(1, $this->audited(MenuEditor::VARIANT_CHANGED, $this->variantOf('Jollof rice', 0)));
        self::assertSame(1, $this->audited(MenuEditor::VARIANT_CHANGED, $this->variantOf('Jollof rice', 1)));
    }

    #[Test]
    public function aClearedCostIsUnpricedNotZero(): void
    {
        $soup = $this->onlyHere('Pepper soup');
        $this->save([self::row($soup, null, '9.50')]);

        $this->save([self::row($soup, null, null)]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertNull($this->dishNamed('Pepper soup')['cost']);

        $this->save([self::row($soup, null, '')]);
        self::assertSame(200, $this->statusCode());
        self::assertNull($this->dishNamed('Pepper soup')['cost']);
    }

    #[Test]
    public function oneRefusedCostSavesNoneAndSaysWhichOnItsField(): void
    {
        $soup = $this->onlyHere('Pepper soup');
        $chin = $this->onlyHere('Chin chin');

        $this->save([self::row($soup, null, '9.50'), self::row($chin, null, '4.505')]);
        self::assertSame(422, $this->statusCode());
        self::assertSame('Enter the cost as a number, like 12.50.', $this->violation('costs.1.cost'));
        self::assertNull($this->violation('costs.0.cost'));
        self::assertNull($this->dishNamed('Pepper soup')['cost'], 'all or none');

        $this->save([self::row($soup, null, '9.50'), self::row($chin, null, '1234567890123456')]);
        self::assertSame(422, $this->statusCode());
        self::assertNotNull($this->violation('costs.1.cost'));
        self::assertSame(0, $this->audited(MenuEditor::DISH_CHANGED, $soup));
    }

    #[Test]
    public function aDishPricedByItsVariantsOrOneNotOnTheMenuIsRefused(): void
    {
        $soup = $this->onlyHere('Pepper soup');
        $rice = $this->onlyHere('Jollof rice');
        $this->addVariantsTo($rice);

        $this->save([self::row($soup, null, '9.50'), self::row($rice, null, '16.00')]);
        self::assertSame(422, $this->statusCode());
        self::assertNotNull($this->violation('costs.1.cost'));
        self::assertSame(['not_found'], Vec\map(Type\vec(Type\shape(['code' => Type\string()], true))->coerce($this->last()['violations'] ?? []), static fn (array $one): string => $one['code']));

        $this->save([self::row($soup, $this->variantOf('Jollof rice', 0), '9.50')]);
        self::assertSame(422, $this->statusCode(), 'a variant of another dish');

        $this->save([self::row(Uuid::v7()->toRfc4122(), null, '9.50')]);
        self::assertSame(422, $this->statusCode());

        $this->save([self::row($soup, null, '9.50'), self::row($soup, null, '10.00')]);
        self::assertSame(422, $this->statusCode(), 'one dish twice');
        self::assertNull($this->dishNamed('Pepper soup')['cost']);
    }

    #[Test]
    public function aCostWithoutCurrencyIdentifiesTheCurrencyRefusalOnItsRow(): void
    {
        $soup = $this->onlyHere('Pepper soup');

        $this->save([['dish' => $soup, 'cost' => ['amount' => '9.50']]]);

        self::assertSame(422, $this->statusCode());
        $violations = Type\vec(Type\shape(['propertyPath' => Type\string(), 'code' => Type\string()], true))->coerce($this->last()['violations'] ?? []);
        self::assertSame(
            [['costs.0.cost', 'cost_currency_required']],
            Vec\map($violations, static fn (array $one): array => [$one['propertyPath'], $one['code']]),
        );
        self::assertNull($this->dishNamed('Pepper soup')['cost']);
    }

    #[Test]
    public function aCostInTheCurrencyTheEventHadIsRefusedNamingTheNewOne(): void
    {
        $soup = $this->onlyHere('Pepper soup');
        self::assertSame(200, $this->changeCurrency('EUR'));

        $this->save([self::row($soup, null, '9.50')]);
        self::assertSame(422, $this->statusCode());
        self::assertSame('EUR', $this->last()['currency'] ?? null);
        self::assertNull($this->dishNamed('Pepper soup')['cost']);

        $this->save([self::row($soup, null, '9.50', 'EUR')]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['amount' => '9.50', 'currency' => 'EUR'], $this->dishNamed('Pepper soup')['cost']);
    }

    #[Test]
    public function theLibrarysLastPriceIsUntouched(): void
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $library = new Dish($organisation, 'Suya', null, ['peanuts'], []);
        $library->setLastPrice(1200, 'GBP');
        self::em()->persist($library);
        self::em()->flush();
        $this->as('POST', $this->path('/courses/' . $this->course() . '/dishes'), ['libraryDishId' => $library->getId()->toRfc4122()]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $suya = Type\string()->coerce($this->last()['dishId'] ?? null);

        $this->save([self::row($suya, null, '15.00')]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::em()->clear();
        $kept = self::em()->find(Dish::class, $library->getId()) ?? self::fail('no dish');
        self::assertSame(1200, $kept->getLastPriceMinor());
        self::assertSame(['amount' => '15.00', 'currency' => 'GBP'], $this->dishNamed('Suya')['cost']);
    }

    #[Test]
    public function withoutBudgetReadOrMenuManageItIsRefused(): void
    {
        $soup = $this->onlyHere('Pepper soup');
        $directory = self::service(WithholdingMembershipDirectory::class);

        $directory->withhold(Permission::BudgetRead);
        $this->save([self::row($soup, null, '9.50')]);
        self::assertSame(403, $this->statusCode());

        $directory->restore();
        $directory->withhold(Permission::MenuManage);
        $this->save([self::row($soup, null, '9.50')]);
        self::assertSame(403, $this->statusCode());

        $directory->restore();
        self::assertNull($this->dishNamed('Pepper soup')['cost']);
    }

    /** @return array{dish: string, variant: ?string, cost: ?array{amount: string, currency: string}} */
    private static function row(string $dish, ?string $variant, ?string $amount, string $currency = 'GBP'): array
    {
        return ['dish' => $dish, 'variant' => $variant, 'cost' => null === $amount ? null : ['amount' => $amount, 'currency' => $currency]];
    }

    /** @param list<array<string, mixed>> $costs */
    private function save(array $costs): void
    {
        $this->as('PUT', $this->path('/costs'), ['costs' => $costs]);
    }

    private function audited(string $action, string $subject): int
    {
        return Iter\count(self::em()->getRepository(AuditEntry::class)->findBy(['subjectId' => Uuid::fromString($subject), 'action' => $action]));
    }

    private function addVariantsTo(string $dishId): void
    {
        $this->as('POST', $this->path('/dishes/' . $dishId . '/variants'), ['variants' => [
            ['name' => 'Chicken', 'for' => 'everyone', 'containsNone' => true],
            ['name' => 'Fish', 'for' => 'everyone', 'containsNone' => true],
        ]]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
    }

    private function onlyHere(string $name): string
    {
        $this->as('POST', $this->path('/courses/' . $this->course() . '/dishes'), ['name' => $name, 'containsNone' => true, 'onlyForEvent' => true]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return Type\string()->coerce($this->last()['dishId'] ?? null);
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

    /** @return list<mixed> */
    private function variantCosts(string $dish): array
    {
        return Vec\map(Type\vec(Type\shape(['cost' => Type\mixed()], true))->coerce($this->dishNamed($dish)['variants']), static fn (array $one): mixed => $one['cost']);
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
