<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\Invitations\InvitationResponder;
use App\Domain\User\Controller\RegisterController;
use App\Domain\User\Http\AccountSerialiser;
use App\Domain\User\Password\PasswordPolicy;
use App\Domain\User\Password\PasswordResolver;
use App\Domain\User\Password\ScriptedBreachedPasswordChecker;
use App\Domain\User\Registration\PendingRegistrations;
use App\Domain\User\UserRegistrar;
use App\Entity\EmailAddress;
use App\Entity\PhoneNumber;
use App\Entity\RefreshToken;
use App\Entity\User;
use App\Entity\VerificationChallenge;
use App\Enum\AccountOrigin;
use App\Enum\ErrorCode;
use App\Http\Access\SignupAvailability;
use App\Http\CodeField;
use App\Http\Exception\ApiException;
use App\Repository\UserRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\RefusingRateLimiterFactory;
use App\Tests\Traits\InvitesPeople;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Mime\Email;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;

final class RegisterTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use InvitesPeople;

    /**
     * A literal password, which is the one thing a registration test cannot do
     * without. The rule is right everywhere else: a credential in source is a
     * credential in every clone of the repository.
     *
     * @mago-expect lint:no-literal-password
     */
    private const string GOOD_PASSWORD = 'a decent passphrase';

    private const int TIMINGS_PER_PATH = 7;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
    }

    #[Test]
    public function previewRefusesStartingAndVerifyingRegistrations(): void
    {
        self::getContainer()->set(SignupAvailability::class, new SignupAvailability(true));

        $this->client->request('GET', '/api/auth/signup');
        self::assertSame(['open' => false], $this->last());
        self::assertTrue($this->client->getResponse()->headers->hasCacheControlDirective('no-store'));

        $this->register('closed@example.com', 'Ada Lovelace', self::GOOD_PASSWORD);
        self::assertSame(403, $this->statusCode());
        self::assertSame(ErrorCode::SignupClosed->type(), $this->last()['type']);

        $this->confirm(Str\repeat('a', 64), '123456');
        self::assertSame(403, $this->statusCode());
        self::assertSame(ErrorCode::SignupClosed->type(), $this->last()['type']);
        $this->client->request('POST', '/api/auth/register', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode([
            'email' => 'invite@example.com',
            'name' => 'Ada Lovelace',
            'password' => self::GOOD_PASSWORD,
            'invitationToken' => Str\repeat('ab', 32),
        ]));
        self::assertSame(403, $this->statusCode());
        self::assertSame(ErrorCode::SignupClosed->type(), $this->last()['type']);
        self::assertArrayNotHasKey('accessToken', $this->last());
        $this->client->request('POST', '/api/guest-links/page', server: ['CONTENT_TYPE' => 'application/json'], content: '{}');
        self::assertSame(404, $this->statusCode());
        self::assertSame(0, self::service(UserRepository::class)->count([]));
        self::assertSame(0, self::em()->getRepository(RefreshToken::class)->count([]));
        self::assertCount(0, self::getMailerMessages());
    }

    /** The same status, shape and handle for a new address and one an account holds (OWASP Authentication Cheat Sheet). */
    #[Test]
    public function aNewAndATakenAddressGetTheSameAnswer(): void
    {
        $this->owner('taken@example.com');

        $new = $this->register('New.Person@Example.COM  ', 'Ada Lovelace', self::GOOD_PASSWORD);
        $newStatus = $this->statusCode();
        $taken = $this->register('taken@example.com', 'Somebody else', self::GOOD_PASSWORD);

        self::assertSame(202, $newStatus);
        self::assertSame(202, $this->statusCode());
        self::assertSame(['registration', 'email'], Vec\keys($new));
        self::assertSame(['registration', 'email'], Vec\keys($taken));
        self::assertMatchesRegularExpression('/^[0-9a-f]{64}$/', Type\string()->coerce($new['registration']));
        self::assertMatchesRegularExpression('/^[0-9a-f]{64}$/', Type\string()->coerce($taken['registration']));
        self::assertSame('new.person@example.com', $new['email']);
        self::assertNull(self::service(UserRepository::class)->findOneByPrimaryEmailAddress('new.person@example.com'), 'no account until the code');
    }

    /** Both hash the password and queue one email with the same writes, so both cost the same once each path has run untimed. */
    #[Test]
    public function aTakenAddressAnswersInTheTimeANewOneDoes(): void
    {
        $this->owner('taken@example.com');
        $registrations = self::service(PendingRegistrations::class);
        $time = static function (string $address) use ($registrations): float {
            $start = \hrtime(true);
            $registrations->start($address, 'Somebody', self::GOOD_PASSWORD, 'en');

            return (\hrtime(true) - $start) / 1e6;
        };

        $time('warm@example.com');
        $time('taken@example.com');

        $new = [];
        $taken = [];

        foreach (Vec\range(1, self::TIMINGS_PER_PATH) as $round) {
            $new[] = $time(Str\format('fresh%d@example.com', $round));
            $taken[] = $time('taken@example.com');
        }

        $newMedian = Math\median($new);
        $takenMedian = Math\median($taken);
        $listed = static fn (array $timings): string => Str\join(Vec\map($timings, static fn (float $ms): string => Str\format('%.1f', $ms)), ', ');

        self::assertLessThan(
            2.0,
            Math\maxva($newMedian, $takenMedian) / Math\maxva(1.0, Math\minva($newMedian, $takenMedian)),
            Str\format('new %s ms, median %.1fms; taken %s ms, median %.1fms', $listed($new), $newMedian, $listed($taken), $takenMedian),
        );
    }

    #[Test]
    public function theAccountIsMadeOnlyByTheCodeAndThenSignedIn(): void
    {
        $handle = Type\string()->coerce($this->register('ada@example.com', 'Ada', self::GOOD_PASSWORD)['registration']);
        $code = $this->codeSentTo('ada@example.com');

        $this->client->request('POST', '/api/auth/login', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['email' => 'ada@example.com', 'password' => self::GOOD_PASSWORD]));
        self::assertSame(401, $this->statusCode(), 'no account to sign in to yet');
        self::assertSame(ErrorCode::InvalidCredentials->type(), $this->last()['type']);

        $body = $this->confirm($handle, $code);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertIsString($body['accessToken'] ?? null);
        self::assertStringNotContainsString(self::GOOD_PASSWORD, (string) $this->client->getResponse()->getContent());
        $user = self::service(UserRepository::class)->findOneByPrimaryEmailAddress('ada@example.com');
        self::assertNotNull($user);
        self::assertTrue($user->hasVerifiedEmailAddress(), 'the code proved the address');
        self::assertTrue(self::service(PasswordResolver::class)->verify($user, self::GOOD_PASSWORD));
        self::assertSame(1, self::em()->getRepository(RefreshToken::class)->count([]), 'signed in once, by the code');
    }

    #[Test]
    #[DataProvider('registrationSources')]
    public function onlyTheFirstOrganisationGetsAnAllowedSource(mixed $source, ?string $expected): void
    {
        $email = 'source@example.com';
        $registration = $this->register($email, 'Ada', self::GOOD_PASSWORD, $source);
        self::assertSame(202, $this->statusCode());
        self::assertArrayNotHasKey('source', $registration);

        $signedIn = $this->confirm(Type\string()->coerce($registration['registration']), $this->codeSentTo($email));
        self::assertSame(201, $this->statusCode());
        $account = Type\dict(Type\string(), Type\mixed())->coerce($signedIn['account']);
        self::assertArrayNotHasKey('registrationSource', $account);
        $userId = Type\string()->coerce($account['id']);
        $connection = self::em()->getConnection();
        self::assertSame($expected, $connection->fetchOne('SELECT registration_source FROM users WHERE id = ?', [$userId]));

        $server = [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . Type\string()->coerce($signedIn['accessToken']),
        ];
        $this->client->request('PATCH', '/api/auth/complete-profile', server: $server, content: Json\encode([
            'name' => 'Ada',
            'organisationName' => 'First Events',
            'countryCode' => 'GB',
            'timezone' => 'Europe/London',
        ]));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($expected, $connection->fetchOne('SELECT first_source FROM organisations WHERE name = ?', ['First Events']));
        self::assertNull($connection->fetchOne('SELECT registration_source FROM users WHERE id = ?', [$userId]));

        $this->client->request('POST', '/api/orgs', server: $server, content: Json\encode([
            'name' => 'Second Events',
            'countryCode' => 'GB',
            'timezone' => 'Europe/London',
        ]));
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertNull($connection->fetchOne('SELECT first_source FROM organisations WHERE name = ?', ['Second Events']));
        $organisation = Type\dict(Type\string(), Type\mixed())->coerce($this->last()['organisation']);
        self::assertArrayNotHasKey('first_source', $organisation);
        self::assertArrayNotHasKey('firstSource', $organisation);
    }

    /** @return iterable<string, array{mixed, ?string}> */
    public static function registrationSources(): iterable
    {
        foreach (['meta-a', 'meta-b', 'meta-c', 'meta', 'referral', 'email', 'email-co'] as $source) {
            yield $source => [Str\uppercase($source), $source];
        }

        yield 'unknown source' => ['email-co-acme', null];
        yield 'malformed source' => [['meta'], null];
        yield 'no source' => [null, null];
    }

    #[Test]
    public function aTakenAddressGetsNoCodeAndItsOwnerAnEmailAtMostHourly(): void
    {
        self::mockTime('2026-10-17 12:00:00');
        $this->owner('taken@example.com');

        $handle = Type\string()->coerce($this->register('  TAKEN@Example.com ', 'Somebody', self::GOOD_PASSWORD)['registration']);
        $mail = $this->lastMail();
        self::assertSame('taken@example.com', $mail->getTo()[0]->getAddress(), 'the address is normalised before the check');
        self::assertSame('You already have a Soirely account', $mail->getSubject());
        self::assertStringContainsString('/forgot-password', (string) $mail->getTextBody());

        foreach (['000000', '123456'] as $guess) {
            $this->confirm($handle, $guess);
            self::assertSame(ErrorCode::VerificationCodeInvalid->type(), $this->last()['type'], 'every code reads as wrong');
        }
        self::assertSame(1, self::service(UserRepository::class)->count([]), 'no second account');

        self::mockTime('+2 minutes');
        $this->resend($handle);
        self::assertSame(200, $this->statusCode());
        self::assertCount(0, self::getMailerMessages(), 'not again within the hour');

        self::mockTime('+61 minutes');
        $this->resend($handle);
        self::assertSame('You already have a Soirely account', $this->lastMail()->getSubject(), 'and again after it');
    }

    /** A taken address reads exactly as a new one does, so opening the screen tells nobody which it is. */
    #[Test]
    public function theScreenReadsWhetherTheCodeIsLiveExhaustedOrExpired(): void
    {
        self::mockTime('2026-10-17 12:00:00');
        $this->owner('taken@example.com');

        foreach (['fresh@example.com', 'taken@example.com'] as $address) {
            $handle = Type\string()->coerce($this->register($address, 'Someone', self::GOOD_PASSWORD)['registration']);
            self::assertSame('live', $this->opening($handle)['codeState'], $address);

            for ($attempt = 0; $attempt < VerificationChallenge::MAXIMUM_ATTEMPTS; ++$attempt) {
                $this->confirm($handle, '000000');
            }

            self::assertSame('exhausted', $this->opening($handle)['codeState'], $address);
            self::assertSame(['cooldownSeconds', 'codeState'], Vec\keys($this->last()));
        }

        $later = Type\string()->coerce($this->register('later@example.com', 'Later', self::GOOD_PASSWORD)['registration']);
        self::mockTime('+16 minutes');
        self::assertSame('expired', $this->opening($later)['codeState']);
    }

    #[Test]
    public function aCodeSentAsANumberIsAFieldErrorAndCostsNoAttempt(): void
    {
        $handle = Type\string()->coerce($this->register('number@example.com', 'Number', self::GOOD_PASSWORD)['registration']);

        $this->client->request('POST', '/api/auth/register/verify', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['registration' => $handle, 'code' => 123456]));

        self::assertSame(422, $this->statusCode());
        self::assertSame([['propertyPath' => 'code', 'message' => 'Enter the 6-digit code from the email.', 'code' => 'validation_failed']], $this->last()['violations']);
        self::assertSame(0, self::em()->getConnection()->fetchOne('SELECT attempts FROM pending_registrations WHERE email = ?', ['number@example.com']), 'a refused shape spent a try');
    }

    #[Test]
    public function aHandleWorksOnceAndForADay(): void
    {
        self::mockTime('2026-10-17 12:00:00');
        $handle = Type\string()->coerce($this->register('once@example.com', 'Once', self::GOOD_PASSWORD)['registration']);
        $code = $this->codeSentTo('once@example.com');
        $this->confirm($handle, $code);
        self::assertSame(201, $this->statusCode());

        $this->confirm($handle, $code);
        self::assertSame(ErrorCode::RegistrationExpired->type(), $this->last()['type'], 'a second press of the right code: used, not a conflict');

        $later = Type\string()->coerce($this->register('later@example.com', 'Later', self::GOOD_PASSWORD)['registration']);
        self::mockTime('+25 hours');
        $this->confirm($later, '000000');
        self::assertSame(410, $this->statusCode());
        self::assertSame(ErrorCode::RegistrationExpired->type(), $this->last()['type'], 'expired');
    }

    #[Test]
    public function anAddressHeldByAnUnverifiedAccountIsReleasedOnceTheCodeProvesIt(): void
    {
        $mistyped = self::service(UserRegistrar::class)->register('released@example.com', 'Mistyped', self::GOOD_PASSWORD)->user;
        $mistypedId = $mistyped->getId();
        self::em()->clear();

        $handle = Type\string()->coerce($this->register('released@example.com', 'Real owner', self::GOOD_PASSWORD)['registration']);
        self::assertNotNull(self::em()->find(User::class, $mistypedId), 'nothing changes until the code');

        $this->confirm($handle, $this->codeSentTo('released@example.com'));

        self::assertSame(201, $this->statusCode());
        self::assertNull(self::em()->find(User::class, $mistypedId), 'the unverified holder was released');
    }

    /** @param non-empty-string|null $email */
    #[Test]
    #[DataProvider('otherProofs')]
    public function anUnverifiedAddressIsReleasedAloneFromAnAccountThatProvedAnotherWayIn(?string $email, ?string $number): void
    {
        $holder = new User('Ada Obi', null, AccountOrigin::Staff);
        new EmailAddress($holder, 'mistyped@example.com');

        if (null !== $email) {
            new EmailAddress($holder, $email, isPrimary: true)->setVerifiedAt(new DateTimeImmutable());
        }

        if (null !== $number) {
            $phone = new PhoneNumber($holder, $number, true, 'NG');
            $phone->setVerifiedAt(new DateTimeImmutable());
            $holder->addPhoneNumber($phone);
        }

        self::em()->persist($holder);
        self::em()->persist(new RefreshToken($holder, 'the holder session', new DateTimeImmutable('+60 days')));
        self::em()->flush();
        self::em()->clear();

        $handle = Type\string()->coerce($this->register('mistyped@example.com', 'Real owner', self::GOOD_PASSWORD)['registration']);
        $this->confirm($handle, $this->codeSentTo('mistyped@example.com'));

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();
        self::assertSame('Real owner', self::service(UserRepository::class)->findOneByPrimaryEmailAddress('mistyped@example.com')?->getName());
        $kept = self::em()->find(User::class, $holder->getId()) ?? self::fail('the holder was deleted');
        self::assertSame('Ada Obi', $kept->getName());
        self::assertSame(null === $email ? [] : [$email], Vec\map($kept->getEmailAddresses(), static fn (EmailAddress $held): string => $held->getAddress()));
        self::assertSame($number, $kept->getPrimaryPhoneNumber()?->getNumber());
        self::assertSame(1, self::em()->getRepository(RefreshToken::class)->count(['user' => $kept]));
    }

    /** @return iterable<string, array{non-empty-string|null, string|null}> */
    public static function otherProofs(): iterable
    {
        yield 'a verified mobile number' => [null, '+2348031110019'];
        yield 'a verified email address' => ['ada@example.com', null];
    }

    /** "Not your address?" starts again: a fresh handle, and the old one still answers only for itself. */
    #[Test]
    public function registeringAgainGivesAFreshHandle(): void
    {
        $first = $this->register('again@example.com', 'Again', self::GOOD_PASSWORD)['registration'];
        $second = $this->register('again@example.com', 'Again', self::GOOD_PASSWORD)['registration'];

        self::assertNotSame($first, $second);
    }

    #[Test]
    public function aShortPasswordIsRefusedAgainstTheField(): void
    {
        $body = $this->register('short@example.com', 'Short', 'abc');

        self::assertSame(422, $this->client->getResponse()->getStatusCode());
        self::assertSame(ErrorCode::ValidationFailed->type(), $body['type']);
        self::assertSame(
            [['propertyPath' => 'password', 'code' => 'password_too_short']],
            self::pairs($body['violations']),
        );
        self::assertStringContainsString(
            (string) PasswordPolicy::MINIMUM_LENGTH,
            $body['violations'][0]['message'],
            'the message states the number rather than saying "too short"',
        );
    }

    #[Test]
    public function aBreachedPasswordIsRefusedAgainstTheField(): void
    {
        $breached = ScriptedBreachedPasswordChecker::KNOWN[0];

        self::assertSame([], PasswordPolicy::check($breached), 'precondition: long enough to reach the corpus');

        $body = $this->register('breached@example.com', 'Breached', $breached);

        self::assertSame(422, $this->client->getResponse()->getStatusCode());
        self::assertSame(
            [['propertyPath' => 'password', 'code' => 'password_breached']],
            self::pairs($body['violations']),
        );
    }

    #[Test]
    public function aPasswordTooShortIsNotSentToTheCorpus(): void
    {
        // Short AND breached. Only the length failure comes back, which is how
        // the ordering shows: the corpus is never asked about a password that
        // is already refused.
        $body = $this->register('both@example.com', 'Both', 'letmein');

        self::assertSame(
            [['propertyPath' => 'password', 'code' => 'password_too_short']],
            self::pairs($body['violations']),
        );
    }

    #[Test]
    #[DataProvider('badAddresses')]
    public function anAddressThatIsNotOneIsRefused(string $email): void
    {
        $body = $this->register($email, 'Name', self::GOOD_PASSWORD);

        self::assertSame(422, $this->client->getResponse()->getStatusCode());
        self::assertContains(
            ['propertyPath' => 'email', 'code' => 'validation_failed'],
            self::pairs($body['violations']),
        );
    }

    /** @return iterable<string, array{string}> */
    public static function badAddresses(): iterable
    {
        yield 'empty' => [''];
        yield 'no at sign' => ['not-an-address'];
        yield 'no domain' => ['person@'];
        yield 'spaces only' => ['   '];
    }

    #[Test]
    public function aMissingNameIsRefused(): void
    {
        $body = $this->register('noname@example.com', '   ', self::GOOD_PASSWORD);

        self::assertSame(422, $this->client->getResponse()->getStatusCode());
        self::assertContains(
            ['propertyPath' => 'name', 'code' => 'validation_failed'],
            self::pairs($body['violations']),
        );
    }

    #[Test]
    public function aNameLongerThanTheAccountTakesIsRefused(): void
    {
        $body = $this->register('longname@example.com', Str\repeat('a', User::NAME_MAXIMUM + 1), self::GOOD_PASSWORD);

        self::assertSame(422, $this->client->getResponse()->getStatusCode());
        self::assertContains(
            ['propertyPath' => 'name', 'code' => 'validation_failed'],
            self::pairs($body['violations']),
        );
    }

    /**
     * Every bad field at once. A form that reports one per submit makes somebody
     * guess how many more there are.
     */
    #[Test]
    public function everyViolationComesBackTogether(): void
    {
        $body = $this->register('nope', '', 'abc');

        self::assertSame(
            [
                ['propertyPath' => 'email', 'code' => 'validation_failed'],
                ['propertyPath' => 'name', 'code' => 'validation_failed'],
                ['propertyPath' => 'password', 'code' => 'password_too_short'],
            ],
            self::pairs($body['violations']),
        );
    }

    #[Test]
    public function aBodyThatIsNotJsonIsFourHundredRatherThanFourTwentyTwo(): void
    {
        $this->client->request('POST', '/api/auth/register', server: [
            'CONTENT_TYPE' => 'application/json',
        ], content: 'not json');

        self::assertSame(400, $this->client->getResponse()->getStatusCode());
    }

    #[Test]
    public function aMissingFieldIsFourTwentyTwo(): void
    {
        $this->client->request('POST', '/api/auth/register', server: [
            'CONTENT_TYPE' => 'application/json',
        ], content: Json\encode(['email' => 'x@example.com']));

        self::assertSame(422, $this->client->getResponse()->getStatusCode());
    }

    /** The endpoint's invitation path is InvitationTest's; this is the registrar's half of it. */
    #[Test]
    public function registrationThroughAnInvitationArrivesVerified(): void
    {
        $result = self::service(UserRegistrar::class)
            ->registerFromInvitation(self::invitationTo('invited@example.com')[0], 'Invited', self::GOOD_PASSWORD);

        self::em()->flush();

        self::assertTrue(
            $result->user->getPrimaryEmailAddress()?->isVerified() ?? false,
            'the token proved control of the inbox',
        );
        self::assertSame([], $result->user->getPhoneNumbers(), 'and nothing was sent to a phone');
        self::assertTrue(
            $result->user->isVerified(),
            'so the person is through the verification gate without a code',
        );
    }

    #[Test]
    public function anOrdinaryRegistrationIsNotVerified(): void
    {
        $result = self::service(UserRegistrar::class)
            ->register('ordinary@example.com', 'Ordinary', self::GOOD_PASSWORD);

        self::em()->flush();

        self::assertFalse($result->user->getPrimaryEmailAddress()?->isVerified() ?? true);
        self::assertFalse($result->user->isVerified());
    }

    /**
     * The budget is per IP, because there is no account yet. Asserted at the
     * factory, which is the only level it can be asserted at: the limiter is
     * backed by an array cache in test — config/packages/cache.yaml explains
     * why — and `framework.test` resets it after every request, so it cannot
     * be exhausted over HTTP. AssistantTest does the same for the same reason.
     */
    #[Test]
    public function theConfiguredBudgetRunsOut(): void
    {
        $limiter = self::serviceById('limiter.registration', RateLimiterFactoryInterface::class)
            ->create('a-single-network');

        $accepted = 0;
        while ($limiter->consume()->isAccepted() && $accepted < 100) {
            ++$accepted;
        }

        self::assertGreaterThan(0, $accepted, 'the budget refused the first attempt');
        self::assertLessThan(100, $accepted, 'a budget that cannot be exhausted is not a budget');
    }

    /**
     * And that the endpoint actually consults it. Wired by hand rather than
     * over HTTP, for the reason above — this is the half that would otherwise
     * go unasserted, and a controller that forgot to call the limiter would
     * pass every other test in this file.
     */
    #[Test]
    public function theEndpointRefusesWhenTheBudgetIsGone(): void
    {
        $controller = new RegisterController(
            self::service(AccountSerialiser::class),
            self::service(PendingRegistrations::class),
            new RefusingRateLimiterFactory(),
            self::service(CodeField::class),
            self::service(InvitationResponder::class),
            self::service(SignupAvailability::class),
        );

        try {
            $controller->register(Request::create('/api/auth/register', 'POST', content: '{}'));
            self::fail('the endpoint accepted a request with no budget left');
        } catch (ApiException $e) {
            self::assertSame(ErrorCode::TooManyAttempts, $e->errorCode);
            self::assertSame(429, $e->errorCode->status());
            self::assertMatchesRegularExpression('/^Too many sign-ups from this network\. Try again at \d\d:\d\d UTC\.$/', self::worded($e));
            self::assertGreaterThan(0, (int) ($e->headers['Retry-After'] ?? 0));
        }
    }

    #[Test]
    public function anInvitedRegistrationSpendsTheSameBudgetBeforeItsTokenIsRead(): void
    {
        $controller = new RegisterController(
            self::service(AccountSerialiser::class),
            self::service(PendingRegistrations::class),
            new RefusingRateLimiterFactory(),
            self::service(CodeField::class),
            self::service(InvitationResponder::class),
            self::service(SignupAvailability::class),
        );
        $body = Json\encode([
            'email' => 'kemi.l@example.com',
            'name' => 'Kemi Lawal',
            'password' => self::GOOD_PASSWORD,
            'invitationToken' => Str\repeat('ab', 32),
        ]);

        try {
            $controller->register(Request::create('/api/auth/register', 'POST', content: $body));
            self::fail('the invited path skipped the registration budget');
        } catch (ApiException $e) {
            self::assertSame(ErrorCode::TooManyAttempts, $e->errorCode, 'refused for the budget, not for the invented token');
        }
    }

    private function owner(string $address): void
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Owner', self::GOOD_PASSWORD)->user;
        $user->getPrimaryEmailAddress()?->setVerifiedAt(new DateTimeImmutable());
        self::em()->flush();
    }

    /** @return array<string, mixed> */
    private function confirm(#[SensitiveParameter] string $handle, #[SensitiveParameter] string $code): array
    {
        $this->client->request('POST', '/api/auth/register/verify', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['registration' => $handle, 'code' => $code]));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function opening(#[SensitiveParameter] string $handle): array
    {
        $this->client->request('GET', '/api/auth/register/resend', ['registration' => $handle]);
        self::assertSame(200, $this->statusCode());

        return $this->last();
    }

    private function resend(#[SensitiveParameter] string $handle): void
    {
        $this->client->request('POST', '/api/auth/register/resend', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['registration' => $handle]));
    }

    private function codeSentTo(string $address): string
    {
        $mail = $this->lastMail();
        self::assertSame($address, $mail->getTo()[0]->getAddress());

        return Regex\first_match((string) $mail->getTextBody(), '/\b(\d{6})\b/')[1] ?? '';
    }

    private function lastMail(): Email
    {
        return Type\instance_of(Email::class)->coerce(Iter\last(self::getMailerMessages()));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    /** @param array<int, array<string, string>> $violations */
    private static function pairs(array $violations): array
    {
        $pairs = [];

        foreach ($violations as $violation) {
            $pairs[] = ['propertyPath' => $violation['propertyPath'], 'code' => $violation['code']];
        }

        return $pairs;
    }

    /** @return array<string, mixed> */
    private function register(string $email, string $name, #[SensitiveParameter] string $password, mixed $source = null): array
    {
        $this->client->request('POST', '/api/auth/register', server: [
            'CONTENT_TYPE' => 'application/json',
        ], content: Json\encode([
            'email' => $email,
            'name' => $name,
            'password' => $password,
            ...null === $source ? [] : ['source' => $source],
        ]));

        return Json\typed(
            (string) $this->client->getResponse()->getContent(),
            \Psl\Type\dict(\Psl\Type\string(), \Psl\Type\mixed()),
        );
    }
}
