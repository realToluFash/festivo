<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\MenuChoiceOption;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\MenuDishChoice;
use App\Entity\MenuDishVariant;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\NeedKind;
use App\Enum\Permission;
use App\Tests\ApiTestCase;
use App\Tests\Double\WithholdingMembershipDirectory;
use App\Tests\Traits\OnboardsAccounts;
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

final class MenuNeedsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-10-03T09:00:00+00:00'));
        $this->owner = $this->account('owner@ire.events');
        $organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->live($organisation);
        $event = self::em()->find(Event::class, Uuid::fromString($this->eventId)) ?? self::fail('no event');

        $starter = new MenuCourse($event, 'Starter', null, 0);
        $starter->setGuestsChoose(false);
        $soup = new MenuDish($starter, null, 'Pepper soup', null, ['fish'], [], 0);
        $main = new MenuCourse($event, 'Main', null, 1);
        $main->setSkippable(true);
        $jollof = new MenuDish($main, null, 'Jollof rice', null, ['celery'], ['vegan'], 0);
        $suya = new MenuDish($main, null, 'Suya', null, null, ['vegetarian', 'vegan'], 1);
        $stew = new MenuDish($main, null, 'Rice and stew', null, [], ['kosher'], 2);
        $friedRice = new MenuDish($main, null, 'Fried rice', null, [], ['vegetarian'], 3);
        $side = new MenuDishChoice($friedRice, 'And a side?', 1, true, 0);
        $hidden = new MenuDish($main, null, 'Garden salad', null, [], ['vegetarian', 'vegan', 'kosher'], 4);
        $draft = new MenuDishChoice($hidden, 'Which dressing?', 1, true, 0);

        foreach ([
            $starter,
            $soup,
            new MenuDishVariant($soup, 'Full bowl', false, ['fish', 'celery'], [], null, 0),
            new MenuDishVariant($soup, 'Mild bowl', false, [], ['vegetarian'], null, 1),
            new MenuDishVariant($soup, "Children's bowl", true, [], ['vegan', 'kosher'], null, 2),
            $main,
            $jollof,
            $suya,
            $stew,
            new MenuDishVariant($stew, 'Plate', false, [], ['vegetarian'], null, 0),
            new MenuDishVariant($stew, 'Kids plate', true, [], ['vegan', 'kosher'], null, 1),
            $friedRice,
            $side,
            new MenuChoiceOption($side, 'Moi moi', ['eggs'], 0),
            new MenuChoiceOption($side, 'Egg sauce', ['eggs'], 1),
            $hidden,
            $draft,
            new MenuCourse($event, 'Dessert', null, 2),
        ] as $row) {
            self::em()->persist($row);
        }

        self::em()->flush();

        $this->coming([['fullName' => 'Chidi Okonkwo'], ['fullName' => 'Ada Obi']]);
        $this->records('Bisi Adewale', ['gluten'], ['vegetarian']);
        $this->records('Chidi Okonkwo', ['eggs'], ['vegan'], otherAllergy: 'kiwi');
        $this->records('Ada Obi', [], ['vegetarian', 'kosher'], otherDiet: 'no mushrooms');

        $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => 'Kemi Ade']);
        $kemi = Type\shape(['guest' => Type\shape(['id' => Type\string()], true)], true)->coerce($this->last())['guest']['id'];
        $this->as('POST', '/api/events/' . $this->eventId . '/guests/' . $kemi . '/record-reply', ['answer' => 'maybe', 'how' => 'phone', 'replace' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->records('Kemi Ade', ['peanuts'], ['vegan']);

        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $event = self::em()->find(Event::class, Uuid::fromString($this->eventId)) ?? self::fail('no event');
        $walkIn = Guest::walkedIn($event, 'Tunde Bello', 'tunde bello', $owner, new DateTimeImmutable('2026-10-03T09:00:00+00:00'));
        self::em()->persist($walkIn);
        self::em()->flush();
        $this->records('Tunde Bello', ['peanuts'], ['halal']);
    }

    #[Test]
    public function theComingRoomIsCountedByNeedAndEachCourseByThePlatesTheMealStepOffers(): void
    {
        $needs = $this->needs();

        self::assertSame(3, $needs['coming'], 'Bisi and both companions; not Kemi, who is not sure yet, nor the walk-in');
        self::assertTrue($needs['names']);
        self::assertSame(
            [
                ['allergen', 'gluten', 1, ['Bisi Adewale']],
                ['allergen', 'eggs', 1, ['Chidi Okonkwo']],
                ['diet', 'vegetarian', 2, ['Bisi Adewale', 'Ada Obi']],
                ['diet', 'vegan', 1, ['Chidi Okonkwo']],
                ['diet', 'kosher', 1, ['Ada Obi']],
            ],
            Vec\map(self::rows($needs), static fn (array $row): array => [$row['kind'], $row['code'], $row['count'], $row['names']]),
            'no peanuts and no halal: only Kemi and the walk-in have them',
        );

        self::assertSame(
            [
                'gluten' => [['Starter', 'same', 'Pepper soup', true], ['Main', 'choose', null, 3]],
                'eggs' => [['Starter', 'same', 'Pepper soup', true], ['Main', 'choose', null, 2]],
                'vegetarian' => [['Starter', 'same', 'Pepper soup', true], ['Main', 'choose', null, 3]],
                'vegan' => [['Starter', 'same', 'Pepper soup', false], ['Main', 'choose', null, 2]],
                'kosher' => [['Starter', 'same', 'Pepper soup', false], ['Main', 'choose', null, 0]],
            ],
            self::lines($needs),
            'Suya never stated its allergens and suits no allergy; the side choice rules Fried rice out for eggs; Plate counts in place of Rice and stew, its Kids plate and the Children\'s bowl for nothing; Garden salad, hidden by a draft choice, for nothing; a vegan Jollof is not vegetarian; Plate is not kosher by its dish\'s marks; the skippable Main still reads 0 for kosher; Dessert has no dishes and no line',
        );

        self::assertSame(['count' => 2, 'people' => [['name' => 'Chidi Okonkwo', 'words' => ['kiwi']], ['name' => 'Ada Obi', 'words' => ['no mushrooms']]]], $needs['other']);
    }

    #[Test]
    public function withoutGuestsManageTheResponseCarriesCountsAndNoNames(): void
    {
        self::service(WithholdingMembershipDirectory::class)->withhold(Permission::GuestsManage);

        $needs = $this->needs();
        $raw = (string) $this->client->getResponse()->getContent();

        self::assertFalse($needs['names']);
        self::assertSame([1, 1, 2, 1, 1], Vec\map(self::rows($needs), static fn (array $row): mixed => $row['count']));
        self::assertTrue(Iter\all(self::rows($needs), static fn (array $row): bool => null === $row['names']));
        self::assertSame(['count' => 2, 'people' => null], $needs['other']);

        foreach (['Bisi', 'Chidi', 'Ada', 'kiwi', 'mushrooms'] as $word) {
            self::assertFalse(Str\contains($raw, $word), $word . ' is in the response');
        }
    }

    #[Test]
    public function aCompanionNobodyNamedIsShownAsTheGuestOfTheirHost(): void
    {
        $this->as('POST', $this->guests(), ['fullName' => 'Zed Musa', 'companions' => [['fullName' => null]]]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $token = $this->token(Type\shape(['id' => Type\string()], true)->coerce($this->last()['guest'] ?? null)['id']);
        $this->anonymous('/api/guest-links/page', ['token' => $token]);
        $place = Type\vec(Type\shape(['id' => Type\string()], true))->coerce(Type\mixed_dict()->coerce($this->last()['guest'] ?? null)['unnamed'] ?? null)[0]['id'] ?? self::fail('no unnamed place');
        $this->anonymous('/api/guest-links/reply', [
            'token' => $token,
            'answer' => 'coming',
            'unnamed' => [['id' => $place, 'coming' => true, 'needs' => ['allergies' => ['sesame', 'other'], 'otherAllergy' => 'mango']]],
        ]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $needs = $this->needs();
        $sesame = Vec\filter(self::rows($needs), static fn (array $row): bool => 'sesame' === $row['code']);

        self::assertSame([[1, ['Guest of Zed Musa']]], Vec\map($sesame, static fn (array $row): array => [$row['count'], $row['names']]));
        self::assertTrue(Iter\contains(Type\vec(Type\mixed_dict())->coerce(Type\mixed_dict()->coerce($needs['other'])['people'] ?? null), ['name' => 'Guest of Zed Musa', 'words' => ['mango']]));
    }

    #[Test]
    public function aRoomWithNoNeedsHasNoRowsAndNoOther(): void
    {
        foreach (['Bisi Adewale', 'Chidi Okonkwo', 'Ada Obi'] as $name) {
            $this->records($name, [], []);
        }

        $needs = $this->needs();

        self::assertSame([3, [], null], [$needs['coming'], $needs['rows'], $needs['other']]);
    }

    #[Test]
    public function dietaryNeedsNeedMenuRead(): void
    {
        self::service(WithholdingMembershipDirectory::class)->withhold(Permission::MenuRead);

        $this->as('GET', '/api/events/' . $this->eventId . '/menu/needs');

        self::assertSame(403, $this->statusCode());
    }

    /** @return array<string, mixed> */
    private function needs(): array
    {
        $this->as('GET', '/api/events/' . $this->eventId . '/menu/needs');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));

        return Type\dict(Type\string(), Type\mixed())->coerce($this->last()['needs'] ?? null);
    }

    /**
     * @param array<string, mixed> $needs
     *
     * @return list<array<string, mixed>>
     */
    private static function rows(array $needs): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($needs['rows'] ?? null);
    }

    /**
     * @param array<string, mixed> $needs
     *
     * @return array<string, list<array{mixed, mixed, mixed, mixed}>>
     */
    private static function lines(array $needs): array
    {
        $lines = [];

        foreach (self::rows($needs) as $row) {
            $lines[Type\string()->coerce($row['code'])] = Vec\map(
                Type\vec(Type\mixed_dict())->coerce($row['courses'] ?? null),
                static fn (array $line): array => [$line['name'] ?? null, $line['answer'] ?? null, $line['dish'] ?? null, $line['suits'] ?? null],
            );
        }

        return $lines;
    }

    /**
     * @param list<string> $allergies
     * @param list<string> $diets
     */
    private function records(string $name, array $allergies, array $diets, ?string $otherAllergy = null, ?string $otherDiet = null): void
    {
        $id = Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT id FROM guests WHERE full_name = :name', ['name' => $name]));
        $person = self::em()->find(Guest::class, Uuid::fromString($id)) ?? self::fail('no guest');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $none = GuestNeeds::none();
        $allergies = null === $otherAllergy ? $allergies : [...$allergies, NeedKind::OTHER];
        $diets = null === $otherDiet ? $diets : [...$diets, NeedKind::OTHER];
        self::service(GuestNeedsRecord::class)->write($person, new GuestNeeds(
            [...$none->codes, NeedKind::Allergen->value => $allergies, NeedKind::Diet->value => $diets],
            [...$none->others, NeedKind::Allergen->value => $otherAllergy, NeedKind::Diet->value => $otherDiet],
            null,
        ), $owner);
        self::em()->flush();
    }

    /** @param list<array{fullName: ?string}> $companions */
    private function coming(array $companions): void
    {
        $this->as('POST', $this->guests(), ['fullName' => 'Bisi Adewale', 'companions' => Vec\map($companions, static fn (array $one): array => ['fullName' => $one['fullName']])]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $guestId = Type\shape(['id' => Type\string()], true)->coerce($this->last()['guest'] ?? null)['id'];
        $token = $this->token($guestId);
        $this->anonymous('/api/guest-links/page', ['token' => $token]);
        $listed = Type\vec(Type\shape(['id' => Type\string()], true))->coerce(Type\mixed_dict()->coerce($this->last()['guest'] ?? null)['companions'] ?? []);
        $this->anonymous('/api/guest-links/reply', [
            'token' => $token,
            'answer' => 'coming',
            'needs' => ['allergies' => []],
            'companions' => Vec\map_with_key($listed, static fn (int $at, array $companion): array => ['id' => $companion['id'], 'fullName' => $companions[$at]['fullName'] ?? null, 'coming' => true]),
        ]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function token(string $guestId): string
    {
        $this->as('GET', $this->guests() . '/' . $guestId . '/link');

        return Str\after(Type\string()->coerce($this->last()['url'] ?? null), '/i/') ?? self::fail('no token');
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

    private function guests(): string
    {
        return '/api/events/' . $this->eventId . '/guests';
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
