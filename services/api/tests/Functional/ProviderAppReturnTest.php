<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\User\TwoFactor\SecretBox;
use App\Domain\User\UserRegistrar;
use App\Entity\ProviderIdentity;
use App\Entity\TwoFactorFactor;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\IdentityProvider;
use App\Repository\UserRepository;
use App\Tests\ApiTestCase;
use App\Tests\Fixtures\OpenIdConnect\TestCodeRedeemer;
use App\Tests\Fixtures\OpenIdConnect\TestSigningKeys;
use App\Tests\Traits\OnboardsAccounts;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use SensitiveParameter;
use Symfony\Component\Clock\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** Android's Custom Tabs return to the API, then to the app by App Link with a one-time handle (Apple's sign-in, Google's Confirm it's you). */
final class ProviderAppReturnTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    private const string VERIFIER = 'the-app-verifier-of-forty-three-characters-or-more';

    private const string GOOGLE_APP_LINK = 'https://soirely.test/oauth/google/app';

    private static function returnUri(): string
    {
        return (string) ($_SERVER['OAUTH_APPLE_RETURN_URI'] ?? $_ENV['OAUTH_APPLE_RETURN_URI'] ?? \getenv('OAUTH_APPLE_RETURN_URI'));
    }

    private static function googleReturnUri(): string
    {
        return (string) ($_SERVER['OAUTH_GOOGLE_RETURN_URI'] ?? $_ENV['OAUTH_GOOGLE_RETURN_URI'] ?? \getenv('OAUTH_GOOGLE_RETURN_URI'));
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime('2026-10-17 12:00:00');
    }

    #[Test]
    public function aStateTheAppStartedGoesBackToTheAppWithAHandleOnly(): void
    {
        $this->start('app-state');

        $this->client->request('POST', '/api/auth/oauth/apple/return', ['code' => 'apple-code', 'state' => 'app-state']);
        $location = (string) $this->client->getResponse()->headers->get('Location');

        self::assertSame(303, $this->client->getResponse()->getStatusCode());
        self::assertStringStartsWith('https://soirely.test/oauth/apple/app?handle=', $location);
        self::assertStringNotContainsString('apple-code', $location, 'the code never travels in the App Link');
    }

    #[Test]
    public function aStateTheAppNeverStartedIsTheWebs(): void
    {
        $this->client->request('POST', '/api/auth/oauth/apple/return', ['code' => 'apple-code', 'state' => 'web-state']);

        self::assertStringContainsString('/oauth/apple?code=apple-code&state=web-state', (string) $this->client->getResponse()->headers->get('Location'));
    }

    #[Test]
    public function theHandleSignsInOnceWithTheNameAppleSentTheFirstTime(): void
    {
        $handle = $this->returned('app-state', '{"name":{"firstName":"Ada","lastName":"Lovelace"}}');

        $body = $this->exchange($handle, self::VERIFIER);

        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertIsString($body['accessToken'] ?? null);
        self::assertSame('Ada Lovelace', Type\shape(['name' => Type\string()], true)->coerce($body['account'])['name']);

        $this->exchange($handle, self::VERIFIER);
        self::assertSame(ErrorCode::OAuthTokenInvalid->type(), $this->last()['type'], 'a handle works once');
    }

    #[Test]
    public function aHandleRunsOutAfterAMinute(): void
    {
        $handle = $this->returned('app-state');
        self::mockTime('+61 seconds');

        $this->exchange($handle, self::VERIFIER);

        self::assertSame(401, $this->statusCode());
        self::assertSame(ErrorCode::OAuthTokenInvalid->type(), $this->last()['type']);
    }

    /** PKCE binds the handle to the device that started the attempt. */
    #[Test]
    public function aHandleIsRefusedWithAnotherAttemptsVerifier(): void
    {
        $handle = $this->returned('app-state');

        $this->exchange($handle, 'some-other-device-verifier-that-is-long-enough-too');

        self::assertSame(ErrorCode::OAuthTokenInvalid->type(), $this->last()['type']);
        self::assertSame([], self::service(TestCodeRedeemer::class)->redeemed, "Apple's code was never redeemed");
    }

    /** Two-factor gates this way in as it gates the others: a challenge, not tokens. */
    #[Test]
    public function anAccountWithTwoFactorGetsAChallengeInstead(): void
    {
        $handle = $this->returned('app-state');
        $this->exchange($handle, self::VERIFIER);
        $user = Type\instance_of(User::class)->coerce(self::service(UserRepository::class)->findOneByPrimaryEmailAddress('android-person@example.com'));

        $factor = new TwoFactorFactor($user, self::service(SecretBox::class)->seal('JBSWY3DPEHPK3PXP'));
        $factor->activate(new Clock()->now());
        self::service(EntityManagerInterface::class)->persist($factor);
        self::service(EntityManagerInterface::class)->flush();

        $body = $this->exchange($this->returned('second-state'), self::VERIFIER);

        self::assertSame(202, $this->statusCode(), Json\encode($body));
        self::assertIsString($body['twoFactorChallenge'] ?? null);
        self::assertArrayNotHasKey('accessToken', $body);
    }

    #[Test]
    public function appleRedeemsAtTheConfiguredReturnRouteWhenTheAppSendsNone(): void
    {
        $this->exchange($this->returned('app-state'), self::VERIFIER, null);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([['code' => 'apple-code', 'redirectUri' => self::returnUri(), 'appReturn' => false]], self::service(TestCodeRedeemer::class)->redeemed);
    }

    #[Test]
    public function aHandleExchangeWithAForeignRedirectIsRefused(): void
    {
        $this->exchange($this->returned('app-state'), self::VERIFIER, 'https://attacker.example/return');

        self::assertSame(ErrorCode::OAuthTokenInvalid->type(), $this->last()['type']);
        self::assertSame([], self::service(TestCodeRedeemer::class)->redeemed, "Apple's code was never redeemed");
    }

    #[Test]
    public function appleSendingTheSameAppStateTwiceNeverPutsTheCodeInAWebUrl(): void
    {
        $this->returned('app-state');

        $this->client->request('POST', '/api/auth/oauth/apple/return', ['code' => 'second-code', 'state' => 'app-state']);
        $location = (string) $this->client->getResponse()->headers->get('Location');

        self::assertSame(303, $this->client->getResponse()->getStatusCode());
        self::assertSame('https://soirely.test/oauth/apple/app?error=expired', $location);
    }

    #[Test]
    public function anExpiredAppAttemptGoesBackToTheAppWithoutItsCode(): void
    {
        $this->start('app-state');
        self::mockTime('+11 minutes');

        $this->client->request('POST', '/api/auth/oauth/apple/return', ['code' => 'late-code', 'state' => 'app-state']);

        self::assertSame('https://soirely.test/oauth/apple/app?error=expired', $this->client->getResponse()->headers->get('Location'));
    }

    #[Test]
    public function cancellingAtAppleReturnsToTheAppWithNothingToExchange(): void
    {
        $this->start('app-state');

        $this->client->request('POST', '/api/auth/oauth/apple/return', ['state' => 'app-state', 'error' => 'user_cancelled_authorize']);

        self::assertSame('https://soirely.test/oauth/apple/app?error=cancelled', $this->client->getResponse()->headers->get('Location'));
    }

    #[Test]
    public function googleSAnswerToAnAttemptTheAppStartedGoesBackWithAHandleOnly(): void
    {
        $this->start('google-state', 'google');

        $this->client->request('GET', '/api/auth/oauth/google/return', ['code' => 'google-code', 'state' => 'google-state']);
        $location = (string) $this->client->getResponse()->headers->get('Location');

        self::assertSame(303, $this->client->getResponse()->getStatusCode());
        self::assertStringStartsWith(self::GOOGLE_APP_LINK . '?handle=', $location);
        self::assertStringNotContainsString('google-code', $location, 'the code never travels in the App Link');
    }

    /** Google's Cancel answers access_denied with no code: the app closes with no notice, as iOS does. */
    #[Test]
    public function cancellingAtGoogleReturnsToTheAppAsACancel(): void
    {
        $this->start('google-state', 'google');

        $this->client->request('GET', '/api/auth/oauth/google/return', ['error' => 'access_denied', 'state' => 'google-state']);

        self::assertSame(self::GOOGLE_APP_LINK . '?error=cancelled', $this->client->getResponse()->headers->get('Location'));
    }

    /** Google's page left open past the attempt's ten minutes: the app shows its failure, and nothing is redeemed. */
    #[Test]
    public function aGoogleAnswerAfterTheAttemptsLifetimeIsExpired(): void
    {
        $this->start('google-state', 'google');
        self::mockTime('+11 minutes');

        $this->client->request('GET', '/api/auth/oauth/google/return', ['code' => 'late-code', 'state' => 'google-state']);

        self::assertSame(self::GOOGLE_APP_LINK . '?error=expired', $this->client->getResponse()->headers->get('Location'));
    }

    #[Test]
    #[TestWith(['never-started', null])]
    #[TestWith(['apple-state', 'apple'])]
    public function aStateNoGoogleAttemptStartedIsExpired(string $state, ?string $startedAt): void
    {
        if (null !== $startedAt) {
            $this->start($state, $startedAt);
        }

        $this->client->request('GET', '/api/auth/oauth/google/return', ['code' => 'google-code', 'state' => $state]);

        self::assertSame(self::GOOGLE_APP_LINK . '?error=expired', $this->client->getResponse()->headers->get('Location'));
    }

    #[Test]
    public function googleSHandleConfirmsItIsYouRedeemedAtTheApiSReturnWithTheAppSClient(): void
    {
        $user = $this->googleOnly();
        $handle = $this->returnedFromGoogle('google-state');

        $body = $this->prove($user, 'google', ['handle' => $handle, 'codeVerifier' => self::VERIFIER]);

        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertIsString($body['proof'] ?? null);
        self::assertSame([['code' => 'google-code', 'redirectUri' => self::googleReturnUri(), 'appReturn' => true]], self::service(TestCodeRedeemer::class)->redeemed);

        $this->prove($user, 'google', ['handle' => $handle, 'codeVerifier' => self::VERIFIER]);
        self::assertSame(ErrorCode::OAuthTokenInvalid->type(), $this->last()['type'], 'a handle works once');
    }

    #[Test]
    public function googleSHandleNamingAnotherGoogleAccountDoesNotConfirmItIsYou(): void
    {
        $user = $this->googleOnly();
        $handle = $this->returnedFromGoogle('google-state', 'g-other');

        $body = $this->prove($user, 'google', ['handle' => $handle, 'codeVerifier' => self::VERIFIER]);

        self::assertSame(ErrorCode::InvalidCredentials->type(), $body['type'] ?? null, Json\encode($body));
        self::assertSame('That account is not linked to this Soirely account.', $body['detail'] ?? null);
        self::assertArrayNotHasKey('proof', $body);

        $this->prove($user, 'google', ['handle' => $handle, 'codeVerifier' => self::VERIFIER]);
        self::assertSame(ErrorCode::OAuthTokenInvalid->type(), $this->last()['type']);
        self::assertCount(1, self::service(TestCodeRedeemer::class)->redeemed, 'the code is redeemed once');
    }

    #[Test]
    public function googleSHandleIsNotApplesAndApplesSignInRefusesIt(): void
    {
        $user = $this->googleOnly();
        $handle = $this->returnedFromGoogle('google-state');

        $this->prove($user, 'apple', ['handle' => $handle, 'codeVerifier' => self::VERIFIER]);
        self::assertSame(ErrorCode::OAuthTokenInvalid->type(), $this->last()['type']);

        $this->exchange($handle, self::VERIFIER, null);
        self::assertSame(ErrorCode::OAuthTokenInvalid->type(), $this->last()['type']);
        self::assertSame([], self::service(TestCodeRedeemer::class)->redeemed, "Google's code was never redeemed");
    }

    private function start(string $state, string $provider = 'apple'): void
    {
        $this->client->request('POST', '/api/auth/oauth/' . $provider . '/attempts', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode([
            'state' => $state,
            'codeChallenge' => Str\trim_right(Str\replace_every(\base64_encode(\hash('sha256', self::VERIFIER, true)), ['+' => '-', '/' => '_']), '='),
        ]));
        self::assertSame(201, $this->statusCode());
        self::assertSame('apple' === $provider ? self::returnUri() : self::googleReturnUri(), $this->last()['redirectUri'] ?? null);
    }

    private function returned(string $state, ?string $appleUser = null): string
    {
        $this->start($state);
        self::service(TestCodeRedeemer::class)->issue('apple-code', self::VERIFIER, $this->token());

        $this->client->request('POST', '/api/auth/oauth/apple/return', ['code' => 'apple-code', 'state' => $state, ...(null === $appleUser ? [] : ['user' => $appleUser])]);

        return Regex\first_match((string) $this->client->getResponse()->headers->get('Location'), '/handle=([0-9a-f]+)/')[1] ?? '';
    }

    private function returnedFromGoogle(string $state, string $subject = 'g-kemi'): string
    {
        $this->start($state, 'google');
        self::service(TestCodeRedeemer::class)->issue('google-code', self::VERIFIER, $this->token('GOOGLE', $subject, 'kemi@gmail.com'));

        $this->client->request('GET', '/api/auth/oauth/google/return', ['code' => 'google-code', 'state' => $state]);

        return Regex\first_match((string) $this->client->getResponse()->headers->get('Location'), '/handle=([0-9a-f]+)/')[1] ?? '';
    }

    private function googleOnly(): User
    {
        $user = self::service(UserRegistrar::class)->registerFromProvider('kemi@example.com', 'Kemi')->user;
        self::onboard($user);
        self::service(EntityManagerInterface::class)->persist(new ProviderIdentity($user, IdentityProvider::Google, 'g-kemi', 'kemi@gmail.com'));
        self::service(EntityManagerInterface::class)->flush();

        return $user;
    }

    /**
     * @param array<string, string> $providerSignIn
     *
     * @return array<string, mixed>
     */
    private function prove(User $user, string $provider, array $providerSignIn): array
    {
        $this->client->request('POST', '/api/auth/proof', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user),
        ], content: Json\encode(['provider' => $provider, 'providerSignIn' => $providerSignIn]));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function exchange(#[SensitiveParameter] string $handle, #[SensitiveParameter] string $verifier, ?string $redirectUri = ''): array
    {
        $this->client->request('POST', '/api/auth/oauth/apple/handle', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode([
            'handle' => $handle,
            'codeVerifier' => $verifier,
            ...(null === $redirectUri ? [] : ['redirectUri' => '' === $redirectUri ? self::returnUri() : $redirectUri]),
        ]));

        return $this->last();
    }

    private function token(string $provider = 'APPLE', string $subject = 'a-android', string $email = 'android-person@example.com'): string
    {
        $first = static fn (string $name): string => Str\trim(Str\split(Type\string()->coerce($_ENV[$name] ?? $_SERVER[$name] ?? ''), ',')[0] ?? '');

        return self::service(TestSigningKeys::class)->sign([
            'iss' => $first('OAUTH_' . $provider . '_ISSUERS'),
            'aud' => $first('OAUTH_' . $provider . '_CLIENT_IDS'),
            'iat' => new Clock()->now()->modify('-1 minute'),
            'exp' => new Clock()->now()->modify('+1 hour'),
            'sub' => $subject,
            'email' => $email,
            'email_verified' => true,
        ]);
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
