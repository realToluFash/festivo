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
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** The crew link (sc-212706): one for the event, every item in time order by event day, rounded down once it starts, never a name, a note or lateness; replaced, cleared, Finished and called off. */
final class CrewLinkTest extends ApiTestCase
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
    public function theEventHasOneLinkTheSameEachTimeItIsAsked(): void
    {
        $link = $this->link();

        self::assertMatchesRegularExpression('/^[A-Za-z0-9_-]{22}$/', $link['token']);
        self::assertNull($link['replacedAt']);
        self::assertSame($link, $this->link());
    }

    #[Test]
    public function onlyThoseWhoManageTheRunOfShowSeeReplaceOrPreviewTheLink(): void
    {
        $viewer = $this->member('viewer@ire.events', 'Kemi Ade', EventRole::CanView);

        foreach ([['GET', ''], ['POST', '/replace'], ['GET', '/preview']] as [$method, $path]) {
            $this->as($viewer, $method, $this->linkPath() . $path);
            self::assertSame(403, $this->statusCode(), $method . $path);
        }
    }

    #[Test]
    public function beforeTheEventItShowsEveryItemAsPlannedInOneOrderForEachEventDay(): void
    {
        $token = $this->link()['token'];
        $page = $this->page($token);
        $raw = (string) $this->client->getResponse()->getContent();

        self::assertSame(['kind', 'eventId', 'locale', 'at', 'opensAt', 'days'], Vec\keys($page));
        self::assertSame(['order', 'en', null], [$page['kind'], $page['locale'], $page['opensAt']]);
        self::assertSame([
            '2027-03-05' => ['Rehearsal 18:00 ahead'],
            '2027-03-06' => ['Vendors load in 08:02 ahead', 'Welcome 14:00 ahead', 'Ceremony 14:30 ahead', 'First dance 15:00 ahead', 'Last taxis 00:30 ahead'],
        ], $this->order($token));
        self::assertSame(['id' => $this->items['Welcome'], 'title' => 'Welcome', 'place' => 'Garden', 'role' => 'MC', 'lengthMinutes' => 30, 'startsAt' => '2027-03-06T14:00:00+01:00', 'state' => 'ahead'], $this->row($token, 'Welcome'));
        self::assertSame(['id' => $this->items['Last taxis'], 'title' => 'Last taxis', 'place' => null, 'role' => null, 'lengthMinutes' => null, 'startsAt' => '2027-03-07T00:30:00+01:00', 'state' => 'ahead'], $this->row($token, 'Last taxis'));
        foreach (['Tunde', 'Bisi', 'Smile', 'Owambe', 'Funmi', 'late', 'behind', 'planned', 'uest', 'owner', 'note'] as $never) {
            self::assertStringNotContainsString($never, $raw);
        }
        self::assertSame('no-referrer', $this->client->getResponse()->headers->get('Referrer-Policy'));
        self::assertSame('noindex, nofollow', $this->client->getResponse()->headers->get('X-Robots-Tag'));
    }

    #[Test]
    public function aPressMarksItsRowAndKeepsItInTheOrder(): void
    {
        $token = $this->link()['token'];
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'start');
        $this->pressed('First dance', 'start');
        self::assertSame(['Vendors load in 14:00 ahead', 'Welcome 14:00 now', 'First dance 14:00 now', 'Ceremony 14:30 ahead', 'Last taxis 00:30 ahead'], $this->order($token)['2027-03-06']);

        self::mockTime(new DateTimeImmutable('2027-03-06T13:20:00Z'));
        $this->pressed('Welcome', 'done');
        $this->pressed('Ceremony', 'skip');

        self::assertSame(['Welcome 14:00 done', 'First dance 14:00 now', 'Vendors load in 14:20 ahead', 'Ceremony 14:30 skipped', 'Last taxis 00:30 ahead'], $this->order($token)['2027-03-06']);
    }

    #[Test]
    public function startsReadingTheSameFiveMinutesKeepTheOrderTheyHadBeforeRounding(): void
    {
        $token = $this->link()['token'];
        self::mockTime(new DateTimeImmutable('2027-03-06T14:01:00Z'));
        $this->pressed('First dance', 'start');
        self::mockTime(new DateTimeImmutable('2027-03-06T14:04:00Z'));
        $this->pressed('Welcome', 'start');

        self::assertSame(['First dance 15:00 now', 'Vendors load in 15:00 ahead', 'Welcome 15:00 now', 'Ceremony 15:30 ahead', 'Last taxis 00:30 ahead'], $this->order($token)['2027-03-06']);
    }

    #[Test]
    public function anItemRunningPastItsLengthWithNoPressMovesTheTimesOn(): void
    {
        $token = $this->link()['token'];
        self::mockTime(new DateTimeImmutable('2027-03-06T13:00:00Z'));
        $this->pressed('Welcome', 'start');
        self::assertSame('2027-03-06T14:30:00+01:00', $this->row($token, 'Ceremony')['startsAt']);

        self::mockTime(new DateTimeImmutable('2027-03-06T13:47:00Z'));

        self::assertSame('2027-03-06T14:45:00+01:00', $this->row($token, 'Ceremony')['startsAt']);
    }

    /** @return iterable<string, array{string, ?string}> */
    public static function opensAt(): iterable
    {
        yield 'before the event, at the top' => ['2027-03-05T10:00:00Z', null];
        yield 'on day one' => ['2027-03-05T16:00:00Z', '2027-03-05'];
        yield 'on day two' => ['2027-03-06T10:00:00Z', '2027-03-06'];
        yield 'at 02:00 on the morning after day two, still day two' => ['2027-03-07T01:00:00Z', '2027-03-06'];
        yield 'on a day with no item, at the top' => ['2027-03-07T10:00:00Z', null];
    }

    #[Test]
    #[DataProvider('opensAt')]
    public function itOpensAtTheCurrentEventDayWhenThatDayHasItems(string $now, ?string $day): void
    {
        $token = $this->link()['token'];
        self::mockTime(new DateTimeImmutable($now));

        self::assertSame($day, $this->page($token)['opensAt']);
    }

    #[Test]
    public function aScheduleOfOneDayOpensAtTheTop(): void
    {
        $token = $this->link()['token'];
        $this->deleted('Rehearsal');
        self::mockTime(new DateTimeImmutable('2027-03-06T10:00:00Z'));

        self::assertSame(['2027-03-06'], Vec\keys($this->order($token)));
        self::assertNull($this->page($token)['opensAt']);
    }

    #[Test]
    public function aClearedScheduleIsAnEmptyOrderOnTheSameLinkAndShowsItemsAddedLater(): void
    {
        $token = $this->link()['token'];
        foreach (Vec\keys($this->items) as $title) {
            $this->deleted($title);
        }
        self::assertSame(['order', []], [$this->page($token)['kind'], $this->page($token)['days']]);

        $this->item(['title' => 'Breakfast', 'startsAt' => '2027-03-06T09:00']);

        self::assertSame(['2027-03-06' => ['Breakfast 09:00 ahead']], $this->order($token));
    }

    #[Test]
    public function previewShowsExactlyWhatTheLinkShows(): void
    {
        $preview = $this->as($this->owner, 'GET', $this->linkPath() . '/preview');
        self::assertSame(200, $this->statusCode(), Json\encode($preview));

        self::assertSame($this->page($this->link()['token']), $preview);
    }

    #[Test]
    public function replacingItEndsTheOldLinkAloneAndSignalsAtOnce(): void
    {
        $old = $this->link()['token'];
        $cues = $this->as($this->owner, 'GET', $this->cuesPath());
        $hub = self::service(RecordingHub::class);
        $hub->published = [];
        self::mockTime(new DateTimeImmutable('2027-03-02T16:25:00Z'));

        $this->as($this->owner, 'POST', $this->linkPath() . '/replace');
        $answer = $this->answered();

        self::assertNotSame($old, $answer['token']);
        self::assertSame('2027-03-02T17:25:00+01:00', $answer['replacedAt']);
        self::assertSame($answer, $this->link());
        self::assertSame(['kind' => 'gone'], $this->page($old));
        self::assertSame('order', $this->page($answer['token'])['kind']);
        self::assertSame('[]', ($hub->lastOn(RealtimeTopic::EventScreens->for($this->eventId)) ?? self::fail('nothing published'))->getData());
        self::assertSame($cues, $this->as($this->owner, 'GET', $this->cuesPath()));

        $this->opened('/api/crew-links/subscriptions', $old);
        self::assertSame(404, $this->statusCode());
        $this->opened('/api/crew-links/subscriptions', $answer['token']);
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function replacingACueLinkLeavesTheCrewLinkAsItWas(): void
    {
        $link = $this->link();

        $this->as($this->owner, 'POST', $this->cuesPath() . '/replace', ['owner' => 'Tunde']);
        self::assertSame(200, $this->statusCode());

        self::assertSame($link, $this->link());
    }

    #[Test]
    public function afterTheEventIsFinishedItSaysNothingOfTheEvent(): void
    {
        $token = $this->link()['token'];

        self::mockTime(new DateTimeImmutable('2027-03-08T03:00:00Z'));

        self::assertSame(['kind' => 'gone'], $this->page($token));
    }

    #[Test]
    public function aCalledOffEventEndsItTheSameWay(): void
    {
        $token = $this->link()['token'];
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::assertSame(['kind' => 'gone'], $this->page($token));
    }

    #[Test]
    public function aTokenNeverIssuedOrMadeForCuesFindsNothing(): void
    {
        $cue = Type\shape(['links' => Type\vec(Type\shape(['token' => Type\string()], true))], true)->coerce($this->as($this->owner, 'GET', $this->cuesPath()))['links'][0]['token'];

        foreach ([Str\repeat('q', 22), '', $cue] as $token) {
            $this->opened('/api/crew-links/page', $token);
            self::assertSame(404, $this->statusCode());
        }

        $this->opened('/api/cue-links/page', $this->link()['token']);
        self::assertSame(404, $this->statusCode());
    }

    private function sample(): void
    {
        $this->item(['title' => 'Last taxis', 'startsAt' => '2027-03-07T00:30']);
        $this->item(['title' => 'Vendors load in', 'startsAt' => '2027-03-06T08:02', 'lengthMinutes' => 60, 'place' => 'Ballroom', 'showToGuests' => false]);
        $this->item(['title' => 'First dance', 'startsAt' => '2027-03-06T15:00', 'lengthMinutes' => 30, 'place' => 'Hall', 'showToGuests' => true]);
        $this->item(['title' => 'Welcome', 'startsAt' => '2027-03-06T14:00', 'lengthMinutes' => 30, 'place' => 'Garden', 'ownerName' => 'Tunde', 'ownerRole' => 'MC', 'note' => 'Smile']);
        $this->item(['title' => 'Ceremony', 'startsAt' => '2027-03-06T14:30', 'lengthMinutes' => 60, 'place' => 'Garden', 'ownerName' => 'Bisi']);
        $this->item(['title' => 'Rehearsal', 'startsAt' => '2027-03-05T18:00', 'lengthMinutes' => 45, 'place' => 'Hall']);
    }

    private function deleted(string $title): void
    {
        $this->client->request('DELETE', '/api/events/' . $this->eventId . '/schedule/items/' . $this->items[$title], server: [
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($this->owner),
            'HTTP_IF_MATCH' => '"1"',
        ]);
        self::assertLessThan(300, $this->statusCode(), (string) $this->client->getResponse()->getContent());
    }

    private function linkPath(): string
    {
        return '/api/events/' . $this->eventId . '/crew-link';
    }

    private function cuesPath(): string
    {
        return '/api/events/' . $this->eventId . '/cue-links';
    }

    /** @return array{token: string, replacedAt: ?string} */
    private function link(): array
    {
        $this->as($this->owner, 'GET', $this->linkPath());

        return $this->answered();
    }

    /** @return array{token: string, replacedAt: ?string} */
    private function answered(): array
    {
        $answer = $this->last();
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        return Type\shape(['token' => Type\string(), 'replacedAt' => Type\nullable(Type\string())])->coerce($answer);
    }

    private function opened(string $path, #[SensitiveParameter] string $token): void
    {
        $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => $token]));
    }

    /** @return array<string, mixed> */
    private function page(#[SensitiveParameter] string $token): array
    {
        $this->opened('/api/crew-links/page', $token);
        self::assertSame(200, $this->statusCode(), (string) $this->client->getResponse()->getContent());

        return $this->last();
    }

    /** @return list<array{day: string, items: list<array<string, mixed>>}> */
    private function days(#[SensitiveParameter] string $token): array
    {
        return Type\vec(Type\shape(['day' => Type\string(), 'items' => Type\vec(Type\dict(Type\string(), Type\mixed()))]))->coerce($this->page($token)['days'] ?? null);
    }

    /** @return array<string, list<string>> each day's rows as title, time and state */
    private function order(#[SensitiveParameter] string $token): array
    {
        $order = [];

        foreach ($this->days($token) as $day) {
            $order[$day['day']] = Vec\map($day['items'], static function (array $item): string {
                $row = Type\shape(['title' => Type\string(), 'startsAt' => Type\string(), 'state' => Type\string()], true)->coerce($item);

                return $row['title'] . ' ' . Str\slice($row['startsAt'], 11, 5) . ' ' . $row['state'];
            });
        }

        return $order;
    }

    /** @return array<string, mixed> */
    private function row(#[SensitiveParameter] string $token, string $title): array
    {
        foreach ($this->days($token) as $day) {
            foreach ($day['items'] as $item) {
                if ($title === $item['title']) {
                    return $item;
                }
            }
        }

        self::fail('no row for ' . $title);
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

    private function live(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => 'Owambe', 'type' => 'wedding', 'startsAt' => '2027-03-05T14:00', 'endsAt' => '2027-03-07T14:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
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

    /** @param array<string, mixed>|null $body
     * @return array<string, mixed> */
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
