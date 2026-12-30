<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Deletion\Restorer;
use App\Domain\Budget\Share\ShareCard;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\BudgetLine;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\ScheduledPayment;
use App\Entity\User;
use App\Entity\Vendor;
use App\Entity\VendorEngagement;
use App\Enum\DeletedKind;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\VendorCategory;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Encoding\Base64;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use stdClass;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\RateLimiter\Storage\InMemoryStorage;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

final class BudgetSharesTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string PASSPHRASE = 'marigold lace';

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
        $this->eventId = $this->newEvent('Europe/London');
    }

    #[Test]
    public function aLinkIsMadeWithATokenOfAtLeast128BitsKeptOnlyAsItsHash(): void
    {
        [$id, $token] = $this->create(['scope' => 'whole']);

        self::assertMatchesRegularExpression('/^[A-Za-z0-9_-]{22,}$/', $token);
        self::assertGreaterThanOrEqual(16, Str\Byte\length(Base64\decode($token, Base64\Variant::UrlSafe, explicitPadding: false)));
        $row = Type\dict(Type\string(), Type\mixed())->coerce(self::em()->getConnection()->fetchAssociative('SELECT * FROM budget_share_links WHERE id = :id', ['id' => $id]));
        self::assertSame(\hash('sha256', $token), $row['token_hash']);
        self::assertNotContains($token, Vec\values($row));
    }

    #[Test]
    public function theListSaysWhatEachLinkShowsWhoMadeItAndThatItIsLive(): void
    {
        $this->addCost('Flowers', '400', 'flowers');
        $this->create(['scope' => 'category', 'category' => 'flowers', 'endsOn' => '2027-04-01', 'passphrase' => self::PASSPHRASE]);

        $read = $this->as($this->owner, 'GET', $this->links());

        self::assertSame(200, $this->statusCode(), Json\encode($read));
        self::assertSame(['flowers'], $read['categories']);
        self::assertSame('2027-03-01', $read['today']);
        $link = Type\shape([
            'scope' => Type\string(),
            'category' => Type\nullable(Type\string()),
            'endsOn' => Type\nullable(Type\string()),
            'passphrase' => Type\bool(),
            'opens' => Type\int(),
            'lastOpenedAt' => Type\nullable(Type\string()),
            'createdBy' => Type\string(),
            'live' => Type\bool(),
        ], true)->coerce(Type\vec(Type\mixed())->coerce($read['links'])[0] ?? null);
        self::assertSame(['category', 'flowers', '2027-04-01', true, 0, null, 'Harriet Cole', true], [
            $link['scope'], $link['category'], $link['endsOn'], $link['passphrase'], $link['opens'], $link['lastOpenedAt'], $link['createdBy'], $link['live'],
        ]);
    }

    #[Test]
    public function theEventsLeadAndAnAdministratorMakeAndRevokeLinks(): void
    {
        $lead = $this->member('lead@bloom.events', 'Lena Park', EventRole::Lead);
        $admin = $this->account('admin@bloom.events', 'Ade Bello');
        $this->joinAs($admin, SeededRole::Admin);

        foreach ([$lead, $admin] as $who) {
            $made = $this->as($who, 'POST', $this->links(), ['scope' => 'whole']);
            self::assertSame(201, $this->statusCode(), Json\encode($made));
            $id = Type\shape(['id' => Type\string()], true)->coerce($made['link'] ?? null)['id'];
            $this->as($who, 'DELETE', $this->links($id));
            self::assertSame(200, $this->statusCode());
        }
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
    public function someoneOnTheEventWithoutTheBudgetIsRefused403(EventRole $on): void
    {
        [$id] = $this->create(['scope' => 'whole']);
        $member = $this->member('member@bloom.events', 'Sam Reid', $on);

        foreach ([['GET', $this->links(), null], ['POST', $this->links(), ['scope' => 'whole']], ['DELETE', $this->links($id), null]] as [$method, $path, $body]) {
            $this->as($member, $method, $path, $body);
            self::assertSame(403, $this->statusCode(), $method . ' ' . $path);
            self::assertSame(ErrorCode::PermissionRequired->type(), $this->last()['type'] ?? null);
        }
    }

    #[Test]
    public function someoneNotOnTheEventIsRefused404(): void
    {
        [$id] = $this->create(['scope' => 'whole']);
        $stranger = $this->account('stranger@else.where', 'Stranger');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'GB', 'Europe/London');
        self::em()->flush();

        foreach ([['GET', $this->links(), null], ['POST', $this->links(), ['scope' => 'whole']], ['DELETE', $this->links($id), null]] as [$method, $path, $body]) {
            $this->as($stranger, $method, $path, $body);
            self::assertSame(404, $this->statusCode(), $method . ' ' . $path);
        }
    }

    /** @return iterable<string, array{array<string, string>, string, string, array<string, string>}> */
    public static function refusedLinks(): iterable
    {
        yield 'a category link with no category' => [['scope' => 'category'], 'category', 'validation.share_category_required', []];
        yield 'a payer link with no payer' => [['scope' => 'payer'], 'payerId', 'validation.share_payer_required', []];
        yield 'a payer from no event' => [['scope' => 'payer', 'payerId' => '0190a3b2-0000-7000-8000-000000000000'], 'payerId', 'validation.share_payer_gone', []];
        yield 'an end date of today' => [['scope' => 'whole', 'endsOn' => '2027-03-01'], 'endsOn', 'validation.share_ends_on_after_today', []];
        yield 'an end date in the past' => [['scope' => 'whole', 'endsOn' => '2027-02-11'], 'endsOn', 'validation.share_ends_on_after_today', []];
        yield 'a passphrase of 7' => [['scope' => 'whole', 'passphrase' => 'tunde26'], 'passphrase', 'validation.share_passphrase_too_short', ['{min}' => '8']];
        yield 'a passphrase of 65' => [['scope' => 'whole', 'passphrase' => Str\repeat('é', 65)], 'passphrase', 'validation.share_passphrase_too_long', ['{max}' => '64']];
        yield 'no scope' => [['scope' => 'everything'], 'scope', 'validation.share_scope_required', []];
    }

    /**
     * @param array<string, string> $body
     * @param array<string, string> $parameters
     */
    #[Test]
    #[DataProvider('refusedLinks')]
    public function aLinkTheFormRefusesTheApiRefuses(array $body, string $path, string $key, array $parameters): void
    {
        $this->as($this->owner, 'POST', $this->links(), $body);

        self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(self::service(TranslatorInterface::class)->trans($key, $parameters, null, 'en'), $this->violation($path)['message'] ?? null);
        self::assertSame(0, self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM budget_share_links'));
    }

    #[Test]
    public function aPassphraseOf8To64CharactersAnyOfThemSpacesIsTaken(): void
    {
        $this->create(['scope' => 'whole', 'passphrase' => '        ']);
        $this->create(['scope' => 'whole', 'passphrase' => Str\repeat('é', 64)]);

        self::assertSame(2, self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM budget_share_links WHERE passphrase_hash IS NOT NULL'));
    }

    #[Test]
    public function theEndDateIsAfterTodayOnTheEventsClockAndTheLinkOpensThroughItsLastDay(): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-01T23:30:00Z'));
        $this->eventId = $this->newEvent('Pacific/Auckland');

        $this->as($this->owner, 'POST', $this->links(), ['scope' => 'whole', 'endsOn' => '2027-03-02']);
        self::assertSame(422, $this->statusCode());

        [, $token] = $this->create(['scope' => 'whole', 'endsOn' => '2027-03-03']);
        self::mockTime(new DateTimeImmutable('2027-03-03T10:59:00Z'));
        $this->open($token);
        self::assertSame(200, $this->statusCode());

        self::mockTime(new DateTimeImmutable('2027-03-03T11:01:00Z'));
        $this->open($token);
        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function revokedEndedAndNeverMadeAllGiveTheSameAnswer(): void
    {
        [$id, $token] = $this->create(['scope' => 'whole']);
        [, $ending] = $this->create(['scope' => 'whole', 'endsOn' => '2027-03-02']);
        $this->open('ZZZZZZZZZZZZZZZZZZZZZZ');
        $never = [$this->statusCode(), $this->answer()];

        $revoked = $this->as($this->owner, 'DELETE', $this->links($id));
        self::assertFalse(Type\shape(['live' => Type\bool()], true)->coerce($revoked['link'] ?? null)['live']);
        $this->open($token);
        self::assertSame($never, [$this->statusCode(), $this->answer()]);

        self::mockTime(new DateTimeImmutable('2027-03-03T00:00:01Z'));
        $this->open($ending);
        self::assertSame($never, [$this->statusCode(), $this->answer()]);
        self::assertSame(404, $never[0]);
    }

    #[Test]
    public function revokingTwiceKeepsTheFirstMoment(): void
    {
        [$id] = $this->create(['scope' => 'whole']);
        $first = $this->as($this->owner, 'DELETE', $this->links($id));
        self::mockTime(new DateTimeImmutable('2027-03-01T11:00:00Z'));
        $second = $this->as($this->owner, 'DELETE', $this->links($id));

        self::assertSame(200, $this->statusCode());
        self::assertSame(Type\shape(['revokedAt' => Type\string()], true)->coerce($first['link'] ?? null), Type\shape(['revokedAt' => Type\string()], true)->coerce($second['link'] ?? null));
    }

    #[Test]
    public function aPayersLinkOpensNothingWhileThePayerIsRemovedAndOpensAgainOnUndo(): void
    {
        $mum = $this->addPayer('Mum');
        [, $token] = $this->create(['scope' => 'payer', 'payerId' => $mum]);
        $this->open('ZZZZZZZZZZZZZZZZZZZZZZ');
        $never = $this->answer();

        $this->as($this->owner, 'DELETE', $this->payers($mum));
        self::assertSame(204, $this->statusCode());
        $this->open($token);
        self::assertSame([404, $never], [$this->statusCode(), $this->answer()]);

        $this->as($this->owner, 'DELETE', $this->payers($mum) . '/removal');
        self::assertSame(200, $this->statusCode());
        $this->open($token);
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function aDeletedEventsLinkGivesTheNeverMadeAnswerAndOpensAgainOnRestore(): void
    {
        [, $token] = $this->create(['scope' => 'whole']);
        $this->open('ZZZZZZZZZZZZZZZZZZZZZZ');
        $never = [$this->statusCode(), $this->answer()];

        $this->as($this->owner, 'DELETE', '/api/events/' . $this->eventId);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();
        $this->open($token);
        self::assertSame($never, [$this->statusCode(), $this->answer()]);

        self::service(Restorer::class)->restore(DeletedKind::Event, Uuid::fromString($this->eventId), 'Adaeze from support');
        self::em()->clear();
        $this->open($token);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function aPayersLinkShowsTheirShareAndNobodyElses(): void
    {
        $dinner = $this->addCost('Dinner', '1000', 'catering');
        $mum = $this->addPayer('Mum');
        $dad = $this->addPayer('Dad');
        $this->as($this->owner, 'PUT', $this->payers('splits'), ['lineIds' => [$dinner], 'split' => ['mode' => 'percent', 'shares' => [
            ['payerId' => $mum, 'percent' => '60.00'],
            ['payerId' => $dad, 'percent' => '40.00'],
        ]]]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $flowers = $this->addCost('Flowers', '200', 'flowers');
        $this->paid($flowers, 5000, 15000);
        $this->as($this->owner, 'PUT', $this->payers('splits'), ['lineIds' => [$flowers], 'split' => ['mode' => 'percent', 'shares' => [
            ['payerId' => $mum, 'percent' => '100.00'],
            ['payerId' => $dad, 'percent' => '0.00'],
        ]]]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        [, $token] = $this->create(['scope' => 'payer', 'payerId' => $mum]);
        [, $dadsToken] = $this->create(['scope' => 'payer', 'payerId' => $dad]);

        $share = $this->share($token);

        self::assertSame('Mum', $share['payer']);
        self::assertSame(['confirmed' => '800.00', 'potential' => '800.00'], $share['total']);
        self::assertSame([
            ['label' => 'Dinner', 'notPriced' => false, 'erased' => false, 'part' => ['confirmed' => '600.00', 'potential' => '600.00'], 'how' => 'percent', 'percent' => '60.00'],
            ['label' => 'Flowers', 'notPriced' => false, 'erased' => false, 'part' => ['confirmed' => '200.00', 'potential' => '200.00'], 'how' => 'percent', 'percent' => '100.00'],
        ], $share['covers']);
        self::assertSame([], $share['lines']);
        self::assertStringNotContainsString('Dad', Json\encode($share));
        self::assertStringNotContainsString('400.00', Json\encode($share));

        $dads = $this->share($dadsToken);

        self::assertSame([['label' => 'Dinner', 'notPriced' => false, 'erased' => false, 'part' => ['confirmed' => '400.00', 'potential' => '400.00'], 'how' => 'percent', 'percent' => '40.00']], $dads['covers']);
        self::assertSame(['recorded' => false, 'paid' => '0.00', 'still' => ['confirmed' => '400.00', 'potential' => '400.00'], 'next' => null], $dads['payments']);
    }

    #[Test]
    public function aCategorysLinkShowsOnlyThatCategory(): void
    {
        $this->addCost('Peonies', '400', 'flowers');
        $this->addCost('Band', '900', 'music');
        [, $token] = $this->create(['scope' => 'category', 'category' => 'flowers']);

        $share = $this->share($token);

        self::assertSame('flowers', $share['category']);
        self::assertSame(['confirmed' => '400.00', 'potential' => '400.00'], $share['total']);
        self::assertSame(['Peonies'], Vec\map(Type\vec(Type\shape(['label' => Type\string()], true))->coerce($share['lines']), static fn (array $line): string => $line['label']));
        self::assertStringNotContainsString('Band', Json\encode($share));
        self::assertNull($share['perHead']);
    }

    #[Test]
    public function aPassphraseIsAskedForAWrongOneSaysSoAndTheRightOneOpensAndIsCounted(): void
    {
        [$id, $token] = $this->create(['scope' => 'whole', 'passphrase' => self::PASSPHRASE]);

        self::assertSame(['kind' => 'passphrase', 'eventName' => 'Summer wedding', 'wrong' => false], $this->open($token));
        self::assertSame(['kind' => 'passphrase', 'eventName' => 'Summer wedding', 'wrong' => true], $this->open($token, 'marigold'));
        self::assertSame(0, $this->opensOf($id));

        self::assertSame('share', $this->open($token, self::PASSPHRASE)['kind'] ?? null);
        self::assertSame(1, $this->opensOf($id));
        $listed = Type\shape(['lastOpenedAt' => Type\string()], true)->coerce(Type\vec(Type\mixed())->coerce($this->as($this->owner, 'GET', $this->links())['links'])[0] ?? null);
        self::assertSame('2027-03-01T10:00:00+00:00', $listed['lastOpenedAt']);
    }

    #[Test]
    public function tenWrongPassphrasesLockTheLinkAndTheRightOneIsRefusedToo(): void
    {
        self::getContainer()->set('limiter.budget_share_passphrase', new RateLimiterFactory(['id' => 'budget_share_passphrase', 'policy' => 'fixed_window', 'limit' => 10, 'interval' => '15 minutes'], new InMemoryStorage()));
        [$id, $token] = $this->create(['scope' => 'whole', 'passphrase' => self::PASSPHRASE]);

        foreach (Vec\range(1, 9) as $_) {
            self::assertTrue($this->open($token, 'wrong one')['wrong'] ?? null);
        }

        $this->open($token, 'wrong one');
        self::assertSame(429, $this->statusCode(), Json\encode($this->last()));
        $this->open($token, self::PASSPHRASE);
        self::assertSame(429, $this->statusCode());
        self::assertSame(ErrorCode::TooManyAttempts->type(), $this->last()['type'] ?? null);
        self::assertGreaterThan(0, (int) $this->client->getResponse()->headers->get('Retry-After'));
        self::assertSame('noindex, nofollow', $this->client->getResponse()->headers->get('X-Robots-Tag'));
        self::assertSame(0, $this->opensOf($id));
    }

    #[Test]
    public function everyAnswerOfTheSignedOutPageIsKeptOutOfSearch(): void
    {
        [, $token] = $this->create(['scope' => 'whole']);

        foreach ([$token, 'ZZZZZZZZZZZZZZZZZZZZZZ'] as $tried) {
            $this->open($tried);
            self::assertSame('noindex, nofollow', $this->client->getResponse()->headers->get('X-Robots-Tag'), $tried);
            self::assertSame('no-referrer', $this->client->getResponse()->headers->get('Referrer-Policy'), $tried);
        }
    }

    #[Test]
    public function theWholeBudgetShowsTheRangePerHeadAndPayments(): void
    {
        $line = $this->addCost('Venue hire', '1000', 'venue');
        $this->paid($line, 25000, 50000);
        [, $token] = $this->create(['scope' => 'whole']);

        $share = $this->share($token);

        self::assertSame(['confirmed' => '1000.00', 'potential' => '1000.00'], $share['total']);
        self::assertSame('Bloom Events', $share['sharedBy']);
        self::assertSame(2, $share['days']);
        self::assertSame(['recorded' => true, 'paid' => '250.00', 'still' => ['confirmed' => '500.00', 'potential' => '500.00'], 'next' => ['amount' => '500.00', 'vendor' => 'The Landmark', 'dueOn' => '2027-05-01']], $share['payments']);
    }

    #[Test]
    public function aMarkedUpEventsShareCarriesNoCostAndNoPayments(): void
    {
        $venue = $this->addCost('Venue hire', '1234.56', 'venue');
        $this->paid($venue, 31111, 0);
        [, $whole] = $this->create(['scope' => 'whole']);
        [, $category] = $this->create(['scope' => 'category', 'category' => 'venue']);
        $mum = $this->addPayer('Mum');
        $dad = $this->addPayer('Dad');
        $this->as($this->owner, 'PUT', $this->payers('splits'), ['lineIds' => [$venue], 'split' => ['mode' => 'percent', 'shares' => [
            ['payerId' => $mum, 'percent' => '50.00'],
            ['payerId' => $dad, 'percent' => '50.00'],
        ]]]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        [, $payer] = $this->create(['scope' => 'payer', 'payerId' => $mum]);
        $line = self::em()->find(BudgetLine::class, Uuid::fromString($venue)) ?? self::fail('no line');
        $line->chargeWithMarkup(200);
        self::em()->flush();

        foreach ([[$whole, '1481.47'], [$category, '1481.47'], [$payer, '740.74']] as [$token, $total]) {
            $share = $this->share($token);
            $body = Json\encode($share);

            self::assertSame(['confirmed' => $total, 'potential' => $total], $share['total'], $body);
            self::assertNull($share['payments']);
            self::assertStringNotContainsString('1234.56', $body);
            self::assertStringNotContainsString('246.91', $body);
            self::assertStringNotContainsString('311.11', $body);
            self::assertStringNotContainsStringIgnoringCase('margin', $body);
            self::assertStringNotContainsStringIgnoringCase('markup', $body);
        }

        $line = self::em()->find(BudgetLine::class, Uuid::fromString($venue)) ?? self::fail('no line');
        $line->chargeAsMarkedUp();
        self::em()->flush();
        self::assertNotNull($this->share($whole)['payments']);
    }

    #[Test]
    public function sendMakesAPayersLinkWithNoPassphraseOrEndAndSendAgainSharesThatSameLink(): void
    {
        $mum = $this->addPayer('Mum');

        $first = $this->send($mum);
        self::assertSame(201, $this->statusCode(), Json\encode($first));
        self::assertTrue($first['made']);
        self::assertStringEndsWith('/b/' . $first['token'], $first['url']);
        self::assertSame(['payer', ['id' => $mum, 'name' => 'Mum'], null, false, true], [
            $first['link']['scope'], $first['link']['payer'], $first['link']['endsOn'], $first['link']['passphrase'], $first['link']['live'],
        ]);

        $again = $this->send($mum);
        self::assertSame(200, $this->statusCode(), Json\encode($again));
        self::assertFalse($again['made']);
        self::assertSame([$first['link']['id'], $first['token']], [$again['link']['id'], $again['token']]);
        self::assertSame('Mum', $this->share($again['token'])['payer']);
        self::assertSame(1, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM budget_share_links')));
    }

    #[Test]
    public function aRevokedLinkIsNeverSentAgainAndSendMakesANewOne(): void
    {
        $mum = $this->addPayer('Mum');
        $first = $this->send($mum);
        $this->as($this->owner, 'DELETE', $this->links($first['link']['id']));
        self::assertSame(200, $this->statusCode());

        $next = $this->send($mum);

        self::assertSame(201, $this->statusCode(), Json\encode($next));
        self::assertNotSame($first['token'], $next['token']);
        $this->open($first['token']);
        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function sendAgainSharesTheMostRecentLiveLinkWhicheverFlowMadeIt(): void
    {
        $mum = $this->addPayer('Mum');
        $this->send($mum);
        [$formId, $formToken] = $this->create(['scope' => 'payer', 'payerId' => $mum, 'passphrase' => self::PASSPHRASE]);

        $again = $this->send($mum);

        self::assertSame(200, $this->statusCode(), Json\encode($again));
        self::assertSame([$formId, $formToken, true], [$again['link']['id'], $again['token'], $again['link']['passphrase']]);
    }

    #[Test]
    public function aLinkWithNoSeedIsNotSharedAgainAndReadsAsEnded(): void
    {
        $mum = $this->addPayer('Mum');
        $old = $this->send($mum);
        self::em()->getConnection()->executeStatement('UPDATE budget_share_links SET seed = NULL');

        self::assertSame('ended', $this->sendingState($mum));

        $next = $this->send($mum);

        self::assertSame(201, $this->statusCode(), Json\encode($next));
        self::assertNotSame($old['link']['id'], $next['link']['id']);
        self::assertSame('sent', $this->sendingState($mum));
    }

    #[Test]
    public function eachPayerReadsNeverSentSentOpenedOrNothingOnceEveryLinkHasEnded(): void
    {
        $mum = $this->addPayer('Mum');
        $dad = $this->addPayer('Dad');
        $nan = $this->addPayer('Nan');
        $this->send($dad);
        $opened = $this->send($mum);
        $this->share($opened['token']);
        $this->share($opened['token']);
        $ended = $this->send($nan);
        $this->as($this->owner, 'DELETE', $this->links($ended['link']['id']));
        $this->create(['scope' => 'whole']);

        $read = $this->as($this->owner, 'GET', $this->payers());

        self::assertSame(200, $this->statusCode(), Json\encode($read));
        $sending = Dict\pull(
            Type\vec(Type\shape(['id' => Type\string(), 'sending' => Type\shape(['state' => Type\string(), 'opens' => Type\int(), 'lastOpenedAt' => Type\nullable(Type\string()), 'passphrase' => Type\bool()])], true))->coerce($read['payers']),
            static fn (array $payer): array => $payer['sending'],
            static fn (array $payer): string => $payer['id'],
        );
        self::assertSame(['state' => 'sent', 'opens' => 0, 'lastOpenedAt' => null, 'passphrase' => false], $sending[$dad]);
        self::assertSame(['opened', 2, '2027-03-01T10:00:00+00:00'], [$sending[$mum]['state'], $sending[$mum]['opens'], $sending[$mum]['lastOpenedAt']]);
        self::assertSame('ended', $sending[$nan]['state']);

        $this->addPayer('Aunt Bea');
        $fresh = Type\vec(Type\shape(['name' => Type\string(), 'sending' => Type\shape(['state' => Type\string()], true)], true))->coerce($this->as($this->owner, 'GET', $this->payers())['payers']);
        self::assertSame(['Aunt Bea' => 'never'], Dict\pull(Vec\filter($fresh, static fn (array $payer): bool => 'Aunt Bea' === $payer['name']), static fn (array $payer): string => $payer['sending']['state'], static fn (array $payer): string => $payer['name']));
    }

    #[Test]
    public function aRemovedPayerIsNotSentToAndNothingIsMade(): void
    {
        $mum = $this->addPayer('Mum');
        $this->as($this->owner, 'DELETE', $this->payers($mum));
        self::assertSame(204, $this->statusCode());

        $this->send($mum);

        self::assertSame(404, $this->statusCode());
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM budget_share_links')));
    }

    #[Test]
    #[DataProvider('withoutTheBudget')]
    public function someoneWithoutTheBudgetCannotSendAndNothingIsMade(EventRole $on): void
    {
        $mum = $this->addPayer('Mum');
        $who = $this->member('someone@bloom.events', 'Sam Reed', $on);

        $this->as($who, 'POST', $this->payers($mum) . '/send');

        self::assertSame(403, $this->statusCode());
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM budget_share_links')));
    }

    #[Test]
    public function aPayersLinkPreviewsInItsMakersLanguageWithNoFigureAndCountsNoOpen(): void
    {
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $owner->setLocale('pt');
        self::em()->flush();
        $this->addCost('Flowers', '400', 'flowers');
        $sent = $this->send($this->addPayer('Mum'));
        $translator = self::service(TranslatorInterface::class);
        $title = $translator->trans('budget_share_card.title', ['event' => 'Summer wedding'], 'messages', 'pt');

        self::assertSame(
            '<title>' . $title . '</title><meta property="og:title" content="' . $title . '">'
            . '<meta property="og:description" content="' . $translator->trans('budget_share_card.description', [], 'messages', 'pt') . '">',
            $this->card($sent['token']),
        );
        self::assertSame('noindex, nofollow', $this->client->getResponse()->headers->get('X-Robots-Tag'));
        self::assertSame('pt', self::em()->getConnection()->fetchOne('SELECT language FROM budget_share_links'));
        self::assertSame(0, $this->opensOf($sent['link']['id']));
    }

    #[Test]
    public function anEndedLinkAndAnyLinkNotAPayersPreviewAsOneThatNeverExisted(): void
    {
        $sent = $this->send($this->addPayer('Mum'));
        [, $whole] = $this->create(['scope' => 'whole']);
        $this->as($this->owner, 'DELETE', $this->links($sent['link']['id']));

        self::assertSame(ShareCard::NOTHING, $this->card($sent['token']));
        self::assertSame(ShareCard::NOTHING, $this->card($whole));
        self::assertSame(ShareCard::NOTHING, $this->card('ZZZZZZZZZZZZZZZZZZZZZZ'));
        self::assertSame(ShareCard::NOTHING, $this->card(''));
    }

    /** @return array{link: array{id: string, scope: string, payer: mixed, endsOn: ?string, passphrase: bool, live: bool, ...}, token: string, url: string, made: bool} */
    private function send(string $payerId): array
    {
        $answer = $this->as($this->owner, 'POST', $this->payers($payerId) . '/send');

        if ($this->statusCode() >= 300) {
            return ['link' => ['id' => '', 'scope' => '', 'payer' => null, 'endsOn' => null, 'passphrase' => false, 'live' => false], 'token' => '', 'url' => '', 'made' => false];
        }

        return Type\shape([
            'link' => Type\shape(['id' => Type\string(), 'scope' => Type\string(), 'payer' => Type\mixed(), 'endsOn' => Type\nullable(Type\string()), 'passphrase' => Type\bool(), 'live' => Type\bool()], true),
            'token' => Type\string(),
            'url' => Type\string(),
            'made' => Type\bool(),
        ])->coerce($answer);
    }

    private function sendingState(string $payerId): string
    {
        $payers = Type\vec(Type\shape(['id' => Type\string(), 'sending' => Type\shape(['state' => Type\string()], true)], true))->coerce($this->as($this->owner, 'GET', $this->payers())['payers']);

        return Dict\pull($payers, static fn (array $payer): string => $payer['sending']['state'], static fn (array $payer): string => $payer['id'])[$payerId] ?? self::fail('no payer ' . $payerId);
    }

    private function card(#[SensitiveParameter] string $token): string
    {
        $this->client->request('GET', '/api/budget-shares/card', server: ['HTTP_X_BUDGET_SHARE' => $token]);
        self::assertSame(200, $this->statusCode());

        return (string) $this->client->getResponse()->getContent();
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array{string, string} the link's id and its token
     */
    private function create(array $body): array
    {
        $made = $this->as($this->owner, 'POST', $this->links(), $body);
        self::assertSame(201, $this->statusCode(), Json\encode($made));
        $read = Type\shape(['link' => Type\shape(['id' => Type\string()], true), 'token' => Type\string()])->coerce($made);

        return [$read['link']['id'], $read['token']];
    }

    /** @return array<string, mixed> */
    private function open(#[SensitiveParameter] string $token, ?string $passphrase = null): array
    {
        $this->client->request('POST', '/api/budget-shares/page', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode(null === $passphrase ? ['token' => $token] : ['token' => $token, 'passphrase' => $passphrase]));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function share(#[SensitiveParameter] string $token): array
    {
        $opened = $this->open($token);
        self::assertSame(200, $this->statusCode(), Json\encode($opened));

        return Type\dict(Type\string(), Type\mixed())->coerce($opened['share'] ?? null);
    }

    private function opensOf(string $id): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT opens FROM budget_share_links WHERE id = :id', ['id' => $id]));
    }

    private function paid(string $lineId, int $paidMinor, int $owedMinor): void
    {
        $event = self::em()->find(Event::class, Uuid::fromString($this->eventId)) ?? self::fail('no event');
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $vendor = new Vendor($organisation, 'The Landmark', VendorCategory::Venue);
        $engagement = new VendorEngagement($event, $vendor);
        (self::em()->find(BudgetLine::class, Uuid::fromString($lineId)) ?? self::fail('no line'))->agreeIn($engagement);
        $deposit = new ScheduledPayment($engagement, 'Deposit', $paidMinor, new DateTimeImmutable('2027-02-01'));
        $deposit->markPaid($paidMinor, new DateTimeImmutable('2027-02-01'), null, new DateTimeImmutable(), $owner);
        self::em()->persist($vendor);
        self::em()->persist($engagement);
        self::em()->persist($deposit);

        if ($owedMinor > 0) {
            self::em()->persist(new ScheduledPayment($engagement, 'Balance', $owedMinor, new DateTimeImmutable('2027-05-01')));
        }

        self::em()->flush();
    }

    private function addPayer(string $name): string
    {
        $body = $this->as($this->owner, 'POST', $this->payers(), ['name' => $name]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['payer'] ?? null)['id'];
    }

    private function addCost(string $label, string $amount, string $category): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/budget/lines', ['label' => $label, 'category' => $category, 'basis' => 'fixed', 'amount' => $amount, 'currency' => 'GBP']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['line'] ?? null)['id'];
    }

    private function newEvent(string $timeZone): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Summer wedding',
            'type' => 'wedding',
            'startsAt' => '2027-06-12T14:00',
            'endsAt' => '2027-06-13T01:00',
            'timeZone' => $timeZone,
            'currency' => 'GBP',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function links(?string $id = null): string
    {
        return '/api/events/' . $this->eventId . '/budget/share-links' . (null === $id ? '' : '/' . $id);
    }

    private function payers(?string $id = null): string
    {
        return '/api/events/' . $this->eventId . '/budget/payers' . (null === $id ? '' : '/' . $id);
    }

    /** @return ?array{propertyPath: string, message: string, code: string, ...} */
    private function violation(string $path): ?array
    {
        $violations = Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string(), 'code' => Type\string()], true))->coerce($this->last()['violations'] ?? []);

        return Vec\filter($violations, static fn (array $one): bool => $one['propertyPath'] === $path)[0] ?? null;
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function joinAs(User $user, SeededRole $seeded): void
    {
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => $seeded]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
    }

    private function member(string $address, string $name, EventRole $on): User
    {
        $user = $this->account($address, $name);
        $this->joinAs($user, SeededRole::Member);
        self::onEvent($user, $this->eventId, $on);

        return $user;
    }

    /**
     * @param array<string, mixed>|stdClass|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, array|stdClass|null $body = null): array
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

    /** @return array<string, mixed> the problem as a person reads it, without the request's own correlation id */
    private function answer(): array
    {
        return Dict\filter_keys($this->last(), static fn (string $key): bool => 'correlationId' !== $key);
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
