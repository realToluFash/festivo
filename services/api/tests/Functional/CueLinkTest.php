<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\RealtimeTopic;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** Cue links (sc-3896): a link for each owner name, the owner's own cues alone, rounded down, never late; replaced, a name losing its items, Finished and called off. */
final class CueLinkTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    /** @var array<string, string> item ids by title */
    private array $items = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:00Z'));
        $this->owner = $this->account('owner@ire.events', 'Funmi Adeyemi');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->live();
        $this->sample();
    }

    #[Test]
    public function namesDifferingOnlyInCaseAndSpacingShareOneLinkNamedAsOnTheirEarliestItem(): void
    {
        $links = $this->links();

        self::assertSame(['Tunde', 'Bisi'], Vec\map($links, static fn (array $link): string => $link['owner']));
        foreach ($links as $link) {
            self::assertMatchesRegularExpression('/^[A-Za-z0-9_-]{22}$/', $link['token']);
            self::assertNull($link['replacedAt']);
        }
        self::assertSame($links, $this->links());
    }

    #[Test]
    public function onlyThoseWhoManageTheRunOfShowSeeReplaceOrPreviewTheLinks(): void
    {
        $viewer = $this->member('viewer@ire.events', 'Kemi Ade', EventRole::CanView);

        $this->as($viewer, 'GET', $this->linksPath());
        self::assertSame(403, $this->statusCode());
        $this->as($viewer, 'POST', $this->linksPath() . '/replace', ['owner' => 'Tunde']);
        self::assertSame(403, $this->statusCode());
        $this->as($viewer, 'POST', $this->linksPath() . '/preview', ['owner' => 'Tunde']);
        self::assertSame(403, $this->statusCode());
    }

    #[Test]
    public function theLinkShowsTheOwnersOwnCuesAloneWithTheirPlannedStartsBeforeTheNight(): void
    {
        $page = $this->page($this->tokenFor('Tunde'));
        $raw = (string) $this->client->getResponse()->getContent();

        self::assertSame(['kind', 'eventId', 'name', 'locale', 'at', 'role', 'place', 'left', 'on', 'later', 'texts'], Vec\keys($page));
        self::assertSame(['cues', 'Tunde', 'en', 'MC', 'Garden', 3], [$page['kind'], $page['name'], $page['locale'], $page['role'], $page['place'], $page['left']]);
        self::assertSame(['id' => $this->items['Welcome'], 'title' => 'Welcome', 'place' => 'Garden', 'note' => 'Smile', 'startsAt' => '2027-03-06T14:00:00+01:00'], $page['on']);
        self::assertSame([
            ['id' => $this->items['First dance'], 'title' => 'First dance', 'place' => 'Hall', 'note' => 'Call the couple', 'startsAt' => '2027-03-06T15:00:00+01:00'],
            ['id' => $this->items['Toasts'], 'title' => 'Toasts', 'place' => 'Garden', 'note' => null, 'startsAt' => '2027-03-06T15:30:00+01:00'],
        ], $page['later']);
        foreach (['Ceremony', 'Bisi', 'Cake', 'Owambe', 'lengthMinutes', '"late"', 'behind', 'planned', 'guest'] as $never) {
            self::assertStringNotContainsString($never, $raw);
        }
        self::assertSame('no-referrer', $this->client->getResponse()->headers->get('Referrer-Policy'));
        self::assertSame('noindex, nofollow', $this->client->getResponse()->headers->get('X-Robots-Tag'));
    }

    #[Test]
    public function theRunningCueIsOnAndDoneAndSkippedCuesAreNeitherShownNorCounted(): void
    {
        $token = $this->tokenFor('Tunde');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'start');

        $running = $this->page($token);
        self::assertSame([$this->items['Welcome'], 3], [$this->idOf($running['on']), $running['left']]);
        self::mockTime(new DateTimeImmutable('2027-03-06T13:25:00Z'));
        $this->pressed('Welcome', 'done');
        $this->pressed('Toasts', 'skip');
        $page = $this->page($token);

        self::assertSame([$this->items['First dance'], 1, [], 'Hall'], [$this->idOf($page['on']), $page['left'], $page['later'], $page['place']]);
        self::assertNull($page['role']);
    }

    /** @return iterable<string, array{string, string}> */
    public static function startedAt(): iterable
    {
        yield 'Toasts, behind Welcome and Ceremony in the Garden, expected at 15:42 reads 15:40' => ['2027-03-06T13:12:40Z', '15:40'];
        yield 'Toasts expected at 15:44 reads 15:40' => ['2027-03-06T13:14:00Z', '15:40'];
        yield 'Toasts expected at 15:45 reads 15:45' => ['2027-03-06T13:15:00Z', '15:45'];
    }

    #[Test]
    #[DataProvider('startedAt')]
    public function whileItHappensTheTimesAreExpectedStartsRoundedDownToFiveMinutes(string $startedAt, string $toasts): void
    {
        $token = $this->tokenFor('Tunde');
        self::mockTime(new DateTimeImmutable($startedAt));
        $this->pressed('Welcome', 'start');

        self::mockTime(new DateTimeImmutable('2027-03-06T13:30:00Z'));

        self::assertSame(['15:00', $toasts], $this->times($this->page($token)));
    }

    #[Test]
    public function aCueRunningPastItsLengthWithNoPressMovesTheTimesOn(): void
    {
        $token = $this->tokenFor('Tunde');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'start');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:20:00Z'));
        $before = $this->times($this->page($token));
        self::assertSame(['15:00', '15:30'], $before);

        self::mockTime(new DateTimeImmutable('2027-03-06T14:20:00Z'));

        self::assertNotSame($before, $this->times($this->page($token)));
    }

    #[Test]
    public function withEveryCueDoneOrSkippedTheLinkThanksThemInTheOrganisationsName(): void
    {
        $token = $this->tokenFor('Bisi');
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Ceremony', 'skip');

        $page = $this->page($token);

        self::assertSame(['allDone', 'Bisi', 'Ìrè Events'], [$page['kind'], $page['name'], $page['organisation']]);
        self::assertArrayNotHasKey('on', $page);
    }

    #[Test]
    public function previewShowsExactlyWhatTheOwnersLinkShows(): void
    {
        $token = $this->tokenFor('Tunde');

        $preview = $this->as($this->owner, 'POST', $this->linksPath() . '/preview', ['owner' => '  tUNDE ']);
        self::assertSame(200, $this->statusCode(), Json\encode($preview));

        $page = $this->page($token);
        $withoutTexts = static fn (array $answer): array => Dict\filter_keys($answer, static fn (int|string $key): bool => 'texts' !== $key);
        self::assertSame($withoutTexts($page), $withoutTexts($preview));
        self::assertSame(['cues' => [], 'running' => false, 'country' => null, 'host' => null, 'on' => null, 'code' => null, 'refused' => null, 'preview' => true], $preview['texts']);
        $this->as($this->owner, 'POST', $this->linksPath() . '/preview', ['owner' => 'Nobody']);
        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function replacingALinkEndsTheOldOneWithNoEventDetailsAndSignalsAtOnce(): void
    {
        $old = $this->tokenFor('Tunde');
        $hub = self::service(RecordingHub::class);
        $hub->published = [];
        self::mockTime(new DateTimeImmutable('2027-03-02T16:25:00Z'));

        $answer = $this->as($this->owner, 'POST', $this->linksPath() . '/replace', ['owner' => 'tunde']);
        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        $tunde = $this->linksIn($answer)[0];

        self::assertNotSame($old, $tunde['token']);
        self::assertSame('2027-03-02T17:25:00+01:00', $tunde['replacedAt']);
        self::assertSame(['kind' => 'gone', 'at' => '2027-03-02T17:25:00+01:00'], $this->page($old));
        self::assertSame('cues', $this->page($tunde['token'])['kind']);
        self::assertSame('[]', ($hub->lastOn(RealtimeTopic::EventScreens->for($this->eventId)) ?? self::fail('nothing published'))->getData());

        $this->client->request('POST', '/api/cue-links/subscriptions', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => $old]));
        self::assertSame(404, $this->statusCode());
        $this->client->request('POST', '/api/cue-links/subscriptions', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => $tunde['token']]));
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function aNameNoItemCarriesHasNoLinkToReplace(): void
    {
        $this->as($this->owner, 'POST', $this->linksPath() . '/replace', ['owner' => 'Nobody']);

        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function aNameThatLosesItsItemsEndsItsLinkAndTheSameLinkWorksOnceItCarriesThemAgain(): void
    {
        $token = $this->tokenFor('Bisi');

        $this->ceremonyOwnedBy('Kemi', 1);
        self::assertSame(['Tunde', 'Kemi'], Vec\map($this->links(), static fn (array $link): string => $link['owner']));
        self::assertSame('gone', $this->page($token)['kind']);

        $this->ceremonyOwnedBy(' bisi', 2);
        self::assertSame(['Tunde', 'bisi'], Vec\map($this->links(), static fn (array $link): string => $link['owner']));
        self::assertSame($token, $this->tokenFor('bisi'));
        self::assertSame(['cues', 'bisi'], [$this->page($token)['kind'], $this->page($token)['name']]);
    }

    #[Test]
    public function afterTheEventIsFinishedTheLinkThanksThemAndSaysNothingElse(): void
    {
        $token = $this->tokenFor('Tunde');

        self::mockTime(new DateTimeImmutable('2027-03-07T03:00:00Z'));

        self::assertSame(['kind' => 'ended', 'name' => 'Tunde', 'locale' => 'en', 'at' => '2027-03-07T04:00:00+01:00'], $this->page($token));
    }

    #[Test]
    public function aCalledOffEventEndsTheLinkTheSameWay(): void
    {
        $token = $this->tokenFor('Tunde');
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::assertSame('ended', $this->page($token)['kind']);
    }

    #[Test]
    public function aTokenNeverIssuedFindsNothing(): void
    {
        $this->client->request('POST', '/api/cue-links/page', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => Str\repeat('q', 22)]));

        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function aRoomScreenLinkOpensNoCuePageAndACueLinkNoRoomScreen(): void
    {
        $screens = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/screen-links');
        $screen = Type\shape(['links' => Type\vec(Type\shape(['token' => Type\string()], true))], true)->coerce($screens)['links'][0]['token'];

        $this->client->request('POST', '/api/cue-links/page', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => $screen]));
        self::assertSame(404, $this->statusCode());

        $this->client->request('POST', '/api/screen-links/screen', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => $this->tokenFor('Tunde')]));
        self::assertSame(404, $this->statusCode());
    }

    private function sample(): void
    {
        $this->item(['title' => 'Welcome', 'startsAt' => '2027-03-06T14:00', 'lengthMinutes' => 30, 'place' => 'Garden', 'ownerName' => 'Tunde', 'ownerRole' => 'MC', 'note' => 'Smile']);
        $this->item(['title' => 'Ceremony', 'startsAt' => '2027-03-06T14:30', 'lengthMinutes' => 60, 'place' => 'Garden', 'ownerName' => 'Bisi']);
        $this->item(['title' => 'First dance', 'startsAt' => '2027-03-06T15:00', 'lengthMinutes' => 30, 'place' => 'Hall', 'ownerName' => ' tunde ', 'note' => 'Call the couple']);
        $this->item(['title' => 'Toasts', 'startsAt' => '2027-03-06T15:30', 'lengthMinutes' => 30, 'place' => 'Garden', 'ownerName' => 'TUNDE  ']);
        $this->item(['title' => 'Cake', 'startsAt' => '2027-03-06T17:00', 'place' => 'Garden']);
    }

    private function ceremonyOwnedBy(string $name, int $version): void
    {
        $this->client->request('PUT', '/api/events/' . $this->eventId . '/schedule/items/' . $this->items['Ceremony'], server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($this->owner),
            'HTTP_IF_MATCH' => '"' . $version . '"',
        ], content: Json\encode(['title' => 'Ceremony', 'startsAt' => '2027-03-06T14:30', 'lengthMinutes' => 60, 'place' => 'Garden', 'ownerName' => $name]));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @param array<string, mixed> $body */
    private function item(array $body): void
    {
        $answer = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/schedule/items', $body);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));
        $this->items[Type\string()->coerce($body['title'])] = Type\string()->coerce($answer['itemId'] ?? null);
    }

    private function pressed(string $title, string $kind): void
    {
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/schedule/items/' . $this->items[$title] . '/presses', ['kind' => $kind], $kind . '-' . $title);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function idOf(mixed $cue): string
    {
        return Type\shape(['id' => Type\string()], true)->coerce($cue)['id'];
    }

    private function linksPath(): string
    {
        return '/api/events/' . $this->eventId . '/cue-links';
    }

    /** @return list<array{owner: string, token: string, replacedAt: ?string}> */
    private function links(): array
    {
        $answer = $this->as($this->owner, 'GET', $this->linksPath());
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        return $this->linksIn($answer);
    }

    /** @param array<string, mixed> $answer
     * @return list<array{owner: string, token: string, replacedAt: ?string}> */
    private function linksIn(array $answer): array
    {
        return Type\vec(Type\shape([
            'owner' => Type\string(),
            'token' => Type\string(),
            'replacedAt' => Type\nullable(Type\string()),
        ]))->coerce($answer['links'] ?? null);
    }

    private function tokenFor(string $owner): string
    {
        foreach ($this->links() as $link) {
            if ($owner === $link['owner']) {
                return $link['token'];
            }
        }

        self::fail('no link for ' . $owner);
    }

    /** @return array<string, mixed> */
    private function page(#[SensitiveParameter] string $token): array
    {
        $this->client->request('POST', '/api/cue-links/page', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => $token]));
        self::assertSame(200, $this->statusCode(), (string) $this->client->getResponse()->getContent());

        return $this->last();
    }

    /** @param array<string, mixed> $page
     * @return list<string> */
    private function times(array $page): array
    {
        return Vec\map(Type\vec(Type\shape(['startsAt' => Type\string()], true))->coerce($page['later'] ?? null), static fn (array $item): string => Str\slice($item['startsAt'], 11, 5));
    }

    private function live(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => 'Owambe', 'type' => 'wedding', 'startsAt' => '2027-03-06T14:00', 'endsAt' => '2027-03-07T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, string $name, EventRole $on): User
    {
        $user = $this->account($address, $name);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => SeededRole::Member]) ?? self::fail('no role');
        self::em()->persist(new Membership($organisation, $user, $role, MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        self::onEvent($user, $this->eventId, $on);

        return $user;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null, ?string $key = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ] + (null === $key ? [] : ['HTTP_IDEMPOTENCY_KEY' => $key]), content: null === $body ? null : Json\encode($body));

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
