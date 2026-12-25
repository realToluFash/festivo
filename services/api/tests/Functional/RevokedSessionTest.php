<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\RevokedSessions;
use App\Domain\User\TokenIssuer;
use App\Domain\User\UserRegistrar;
use App\Entity\PhoneNumber;
use App\Entity\RefreshToken;
use App\Entity\User;
use App\Enum\IdentityProvider;
use App\Repository\RefreshTokenRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\RecordingLogger;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\ReadsSentPhoneCodes;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Encoder\JWTEncoderInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psr\Log\LogLevel;
use Redis;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

final class RevokedSessionTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use ReadsSentPhoneCodes;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    #[Test]
    public function aDeviceEndedFromTheListIsRefusedOnItsNextRequest(): void
    {
        $this->account('listed@example.com');
        $laptop = $this->signIn('listed@example.com');
        $phone = $this->signIn('listed@example.com');

        $this->client->request('DELETE', '/api/auth/sessions/' . $phone['sessionId'], server: [
            'HTTP_AUTHORIZATION' => 'Bearer ' . $laptop['accessToken'],
        ]);
        self::assertSame(204, $this->client->getResponse()->getStatusCode());

        self::assertSame(401, $this->me($phone['accessToken']));
    }

    #[Test]
    public function aSessionNeverRevokedIsUnaffected(): void
    {
        $this->account('untouched@example.com');
        $laptop = $this->signIn('untouched@example.com');
        $phone = $this->signIn('untouched@example.com');

        $this->client->request('DELETE', '/api/auth/sessions/' . $phone['sessionId'], server: [
            'HTTP_AUTHORIZATION' => 'Bearer ' . $laptop['accessToken'],
        ]);

        self::assertSame(200, $this->me($laptop['accessToken']));
    }

    #[Test]
    public function signingOutEndsTheAccessTokenItWasHolding(): void
    {
        $this->account('self@example.com');
        $phone = $this->signIn('self@example.com');

        $this->client->request('POST', '/api/auth/logout', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode([
            'refreshToken' => $phone['refreshToken'],
        ]));
        self::assertSame(204, $this->client->getResponse()->getStatusCode());

        self::assertSame(401, $this->me($phone['accessToken']));
    }

    #[Test]
    public function aReplayedRefreshTokenEndsEveryAccessTokenOfItsChain(): void
    {
        $this->account('replayed@example.com');
        $first = $this->signIn('replayed@example.com');
        $second = $this->refresh($first['refreshToken']);

        $this->refresh($first['refreshToken']);
        self::assertSame(401, $this->client->getResponse()->getStatusCode());

        self::assertSame(401, $this->me($second['accessToken']), 'the newest access token, which the replay did not present');
    }

    /** The shared path of sign out everywhere else (sc-115) and a password change (sc-116). */
    #[Test]
    public function everySessionButTheOneKeptIsRefused(): void
    {
        $user = $this->account('except@example.com');
        $laptop = $this->signIn('except@example.com');
        $phone = $this->signIn('except@example.com');
        $tablet = $this->signIn('except@example.com');

        $ended = self::service(TokenIssuer::class)->revokeAllExcept($user, Uuid::fromString(Type\string()->coerce($laptop['sessionId'])));

        self::assertCount(3, $ended, "registering's own session, the phone's and the tablet's");
        self::assertSame(401, $this->me($phone['accessToken']));
        self::assertSame(401, $this->me($tablet['accessToken']));
        self::assertSame(200, $this->me($laptop['accessToken']));
    }

    /** The path of a password reset and of a two-factor recovery. */
    #[Test]
    public function everySessionOfTheAccountIsRefused(): void
    {
        $user = $this->account('all@example.com');
        $laptop = $this->signIn('all@example.com');
        $phone = $this->signIn('all@example.com');

        self::service(TokenIssuer::class)->revokeAllFor($user);

        self::assertSame(401, $this->me($laptop['accessToken']));
        self::assertSame(401, $this->me($phone['accessToken']));
    }

    /** Unlinking a provider signs out the sessions it started (sc-510). */
    #[Test]
    public function aSessionStartedThroughAnUnlinkedProviderIsRefused(): void
    {
        $user = $this->account('unlinked@example.com');
        $google = self::service(TokenIssuer::class)->issueFor($user, null, IdentityProvider::Google);
        self::em()->flush();
        $laptop = $this->signIn('unlinked@example.com');

        self::assertCount(1, self::service(TokenIssuer::class)->revokeSignedInWith($user, IdentityProvider::Google));

        self::assertSame(401, $this->me($google->accessToken));
        self::assertSame(200, $this->me($laptop['accessToken']));
    }

    #[Test]
    public function theRefusalIsAnExpiredTokensWordForWord(): void
    {
        $this->account('alike@example.com');
        $phone = $this->signIn('alike@example.com');
        $this->client->request('POST', '/api/auth/logout', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode([
            'refreshToken' => $phone['refreshToken'],
        ]));

        $revoked = $this->refusal($phone['accessToken']);
        $expired = $this->refusal(self::service(JWTEncoderInterface::class)->encode([
            'username' => $this->find($phone['refreshToken'])?->getUser()->getUserIdentifier(),
            'iat' => \time() - 3600,
            'exp' => \time() - 60,
        ]));

        self::assertSame($expired, $revoked);
    }

    #[Test]
    public function anEntryLastsAsLongAsAnAccessTokenAndNoLonger(): void
    {
        $user = $this->account('lifetime@example.com');
        $phone = $this->signIn('lifetime@example.com');
        $chain = $this->find($phone['refreshToken'])?->getChainId();
        self::assertNotNull($chain);

        self::service(TokenIssuer::class)->revokeAllFor($user);

        $ttl = Type\int()->coerce(self::getContainer()->getParameter('lexik_jwt_authentication.token_ttl'));
        $left = Type\int()->coerce(self::service(Redis::class)->ttl('revoked_session:' . $chain->toRfc4122()));

        self::assertGreaterThan($ttl - 5, $left);
        self::assertLessThanOrEqual($ttl, $left);
    }

    #[Test]
    public function anUnreachableListRefusesNobodyAndSaysSo(): void
    {
        $logger = new RecordingLogger();
        $unreachable = new RevokedSessions(new Redis(), $logger, 900);
        $session = Uuid::v7();

        $unreachable->add($session);

        self::assertFalse($unreachable->includes($session));
        self::assertSame(
            [
                ['level' => LogLevel::CRITICAL, 'message' => RevokedSessions::UNREACHABLE],
                ['level' => LogLevel::CRITICAL, 'message' => RevokedSessions::UNREACHABLE],
            ],
            $logger->records,
            'both the write and the check are reported',
        );
    }

    /** @return iterable<string, array{string, string, ?array<string, string>, int}> */
    public static function signedInRequests(): iterable
    {
        yield 'me' => ['GET', '/api/auth/me', null, 200];
        yield 'sessions' => ['GET', '/api/auth/sessions', null, 200];
        yield 'push targets' => ['PUT', '/api/auth/push-targets', ['kind' => 'expo', 'address' => 'ExponentPushToken[once]'], 204];
    }

    #[Test]
    /** @param ?array<string, string> $body */
    #[DataProvider('signedInRequests')]
    public function aSignedInRequestChecksTheListOnce(string $method, string $path, ?array $body, int $status): void
    {
        $logger = new RecordingLogger();
        self::getContainer()->set(RevokedSessions::class, new RevokedSessions(new Redis(), $logger, 900));
        $user = $this->account('once@example.com');
        $phone = self::service(TokenIssuer::class)->issueFor($user);
        self::em()->flush();

        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . $phone->accessToken,
        ], content: null === $body ? null : Json\encode($body));

        self::assertSame($status, $this->client->getResponse()->getStatusCode());
        self::assertSame([RevokedSessions::UNREACHABLE], \array_column($logger->records, 'message'));
    }

    #[Test]
    public function aStaffMembersNightChecksTheListOnce(): void
    {
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-06T18:40:00Z'));
        [$staff, $eventId] = $this->onTheRoster();
        $this->client->getKernel()->shutdown();
        $this->client->getKernel()->boot();
        $logger = new RecordingLogger();
        self::getContainer()->set(RevokedSessions::class, new RevokedSessions(new Redis(), $logger, 900));
        $phone = self::service(TokenIssuer::class)->issueFor(self::em()->find(User::class, $staff->getId()) ?? self::fail('no account'));
        self::em()->flush();

        $this->client->request('GET', '/api/events/' . $eventId . '/my-night', server: [
            'HTTP_AUTHORIZATION' => 'Bearer ' . $phone->accessToken,
        ]);

        self::assertSame(200, $this->client->getResponse()->getStatusCode(), (string) $this->client->getResponse()->getContent());
        self::assertSame([RevokedSessions::UNREACHABLE], \array_column($logger->records, 'message'));
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function claimsNamingNoSession(): iterable
    {
        yield 'no session claim' => [[]];
        yield 'a claim that is not an id' => [[TokenIssuer::SESSION_CLAIM => 'not-a-session']];
    }

    /** @param array<string, mixed> $claims */
    #[Test]
    #[DataProvider('claimsNamingNoSession')]
    public function aTokenNamingNoSessionIsNeitherLookedUpNorLogged(array $claims): void
    {
        $logger = new RecordingLogger();
        self::getContainer()->set(RevokedSessions::class, new RevokedSessions(new Redis(), $logger, 900));
        $user = $this->account('sessionless@example.com');

        $token = self::service(JWTEncoderInterface::class)->encode([
            'username' => $user->getUserIdentifier(),
            'iat' => \time(),
            'exp' => \time() + 600,
        ] + $claims);

        self::assertSame(200, $this->me($token));
        self::assertSame([], $logger->records);
    }

    /** @return array{User, string} an account signed in through its staff link, on a shift of an event running now */
    private function onTheRoster(): array
    {
        $owner = self::service(UserRegistrar::class)->register('owner@roster.example', 'Roster Owner', self::PASSWORD)->user;
        self::onboard($owner, withOrganisation: false);
        $organisation = self::service(OrganisationFounder::class)->found($owner, 'Roster Events', 'NG', 'Africa/Lagos');
        self::em()->flush();

        $event = $this->as($owner, 'POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2027-03-06T16:00',
            'endsAt' => '2027-03-07T02:00',
        ]);
        $eventId = Type\string()->coerce(Type\shape(['event' => Type\shape(['id' => Type\string()], true)], true)->coerce($event)['event']['id']);
        $staffPath = '/api/events/' . $eventId . '/staff';

        $this->as($owner, 'POST', $staffPath . '/jobs', ['name' => 'Waiter', 'access' => 'view']);
        $jobs = Type\vec(Type\shape(['id' => Type\string(), 'name' => Type\string()], true))->coerce($this->as($owner, 'GET', $staffPath)['jobs'] ?? null);
        $job = (Iter\search($jobs, static fn (array $one): bool => 'Waiter' === $one['name']) ?? self::fail('no job'))['id'];

        $person = $this->as($owner, 'POST', $staffPath, ['fullName' => 'Grace Okon', 'job' => $job, 'mobile' => ['countryCode' => 'NG', 'number' => '0803 111 0009']]);
        $staffId = Type\shape(['staff' => Type\shape(['id' => Type\string()], true)], true)->coerce($person)['staff']['id'];

        $shifts = Type\shape(['shifts' => Type\vec(Type\shape(['id' => Type\string()], true))], true)->coerce(
            $this->as($owner, 'POST', $staffPath . '/shifts', ['job' => $job, 'startsAt' => '2027-03-06T17:00', 'endsAt' => '2027-03-07T01:00', 'needed' => 2]),
        )['shifts'];
        $this->as($owner, 'PUT', $staffPath . '/shifts/' . (Iter\first($shifts) ?? self::fail('no shift'))['id'] . '/people/' . $staffId);
        self::assertLessThan(300, $this->client->getResponse()->getStatusCode());

        $link = Type\string()->coerce($this->as($owner, 'POST', $staffPath . '/' . $staffId . '/link')['url'] ?? null);
        $token = Str\after_last($link, '/') ?? self::fail('no token');
        $handle = Type\string()->coerce($this->as(null, 'POST', '/api/staff-links/sign-in/send', ['token' => $token, 'adultConfirmed' => true])['handle'] ?? null);
        $this->as(null, 'POST', '/api/staff-links/sign-in', ['token' => $token, 'handle' => $handle, 'code' => $this->codeTo('+2348031110009')]);
        self::assertSame(200, $this->client->getResponse()->getStatusCode(), (string) $this->client->getResponse()->getContent());
        self::em()->clear();

        $staff = self::em()->getRepository(PhoneNumber::class)->findOneBy(['number' => '+2348031110009'])?->getUser() ?? self::fail('no account');

        return [$staff, $eventId];
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(?User $user, string $method, string $path, ?array $body = null): array
    {
        $server = ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'];

        if (null !== $user) {
            $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
            $server['HTTP_AUTHORIZATION'] = 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who);
        }

        $this->client->request($method, $path, server: $server, content: null === $body ? null : Json\encode($body));
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Revoked', self::PASSWORD)->user;
        self::onboard($user);

        return $user;
    }

    private function find(#[SensitiveParameter] string $plain): ?RefreshToken
    {
        return self::service(RefreshTokenRepository::class)->findOneByHash(TokenIssuer::hash($plain));
    }

    /** @return array{accessToken: string, refreshToken: string, sessionId: string} */
    private function signIn(string $address): array
    {
        $this->client->request('POST', '/api/auth/login', server: [
            'CONTENT_TYPE' => 'application/json',
        ], content: Json\encode(['email' => $address, 'password' => self::PASSWORD]));

        return $this->tokens();
    }

    /** @return array{accessToken: string, refreshToken: string, sessionId: string} */
    private function refresh(#[SensitiveParameter] string $token): array
    {
        $this->client->request('POST', '/api/auth/refresh', server: [
            'CONTENT_TYPE' => 'application/json',
        ], content: Json\encode(['refreshToken' => $token]));

        return 200 === $this->client->getResponse()->getStatusCode()
            ? $this->tokens()
            : ['accessToken' => '', 'refreshToken' => '', 'sessionId' => ''];
    }

    /** @return array{accessToken: string, refreshToken: string, sessionId: string} */
    private function tokens(): array
    {
        $body = Json\typed((string) $this->client->getResponse()->getContent(), Type\shape([
            'accessToken' => Type\string(),
            'refreshToken' => Type\string(),
            'sessionId' => Type\string(),
        ], true));

        return ['accessToken' => $body['accessToken'], 'refreshToken' => $body['refreshToken'], 'sessionId' => $body['sessionId']];
    }

    private function me(#[SensitiveParameter] string $accessToken): int
    {
        $this->client->request('GET', '/api/auth/me', server: ['HTTP_AUTHORIZATION' => 'Bearer ' . $accessToken]);

        return $this->client->getResponse()->getStatusCode();
    }

    /** @return array{status: int, contentType: ?string, challenge: ?string, body: string} */
    private function refusal(#[SensitiveParameter] string $accessToken): array
    {
        $this->me($accessToken);
        $response = $this->client->getResponse();

        return [
            'status' => $response->getStatusCode(),
            'contentType' => $response->headers->get('Content-Type'),
            'challenge' => $response->headers->get('WWW-Authenticate'),
            'body' => Regex\replace((string) $response->getContent(), '/"correlationId":"[^"]*"/', ''),
        ];
    }
}
