<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\EmailDomains\EmailDomains;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\OwnerClaims\ScriptedTxtRecordLookup;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\Organisation\SingleSignOn\OidcExchange;
use App\Domain\Organisation\SingleSignOn\ScriptedProviderDocuments;
use App\Domain\Organisation\SingleSignOn\ServiceUrls;
use App\Domain\Organisation\SingleSignOn\SingleSignIn;
use App\Domain\Organisation\SingleSignOn\SingleSignOnSettings;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\EmailDomain;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Repository\MembershipRepository;
use App\Repository\UserRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\RefusingRateLimiterFactory;
use App\Tests\Fixtures\Saml\TestIdentityProvider;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Regex;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Clock;

/** Single sign-on through a SAML 2.0 provider (sc-107455): Test sign-on, sign-in, and every check a response must pass. */
final class SamlSignOnTest extends ApiTestCase
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string UNCHECKED = 'The sign-in the provider sent back did not pass our checks.';

    protected function setUp(): void
    {
        parent::setUp();
        ScriptedTxtRecordLookup::forgetAll();
        ScriptedProviderDocuments::forgetAll();
    }

    #[Test]
    public function aTestSignOnGoesToTheProviderAndRecordsWhoCameBack(): void
    {
        $this->client->disableReboot();
        [$owner, $organisation] = $this->withSamlProvider();
        $sent = $this->startTest($organisation);

        self::assertSame($this->urls()->samlReplyUrl($this->fresh($organisation)), $sent['acs']);
        self::assertSame($this->urls()->samlEntityId($this->fresh($organisation)), $sent['issuer']);

        $this->answer($organisation, $sent['relayState'], $this->idp()->response(...$this->addressedTo($organisation, ['inResponseTo' => $sent['id'], 'nameId' => 'Folake@ire.events', 'attributes' => ['givenName' => 'Folake', 'sn' => 'Adeyemi']])), '/app/settings/sign-in-rules/single-sign-on');

        $page = $this->page($owner, $organisation);
        self::assertSame(['passed', 'folake@ire.events', 'Folake Adeyemi'], [$page['test'], $page['testedEmail'], $page['testedName']]);
        self::assertSame(['test' => [null, 'worked'], 'email' => [null, 'folake@ire.events']], $this->audited(SingleSignOnSettings::TESTED, $organisation)->getChanges());

        $this->send('POST', $this->path($organisation, 'on'));
        self::assertResponseStatusCodeSame(200, 'a SAML test that worked lets it be switched on');
    }

    #[Test]
    public function aTestSignOnTheChecksRefuseSaysSoAndOneTheProviderRefusesSaysItsOwnWords(): void
    {
        $this->client->disableReboot();
        [$owner, $organisation] = $this->withSamlProvider();
        $now = new Clock()->now();

        foreach ([
            'unsigned' => [['signedBy' => null], 'signature'],
            'signed by another certificate' => [['signedBy' => TestIdentityProvider::named('somebody else')], 'signature'],
            'a signed assertion wrapped around an unsigned one' => [['wrapped' => true], 'unreadable'],
            'another audience' => [['audience' => 'https://evil.example/sp'], 'audience'],
            'no audience' => [['audience' => null], 'audience'],
            'another recipient' => [['recipient' => 'https://evil.example/acs'], 'recipient'],
            'another destination' => [['destination' => 'https://evil.example/acs'], 'destination'],
            'expired past the three minutes allowed' => [['notOnOrAfter' => $now->modify('-4 minutes')], 'time'],
            'not yet valid' => [['notBefore' => $now->modify('+4 minutes')], 'time'],
            'no address' => [['nameIdFormat' => 'urn:oasis:names:tc:SAML:2.0:nameid-format:persistent', 'nameId' => 'f81d4fae', 'attributes' => []], 'no_address'],
            'an address outside the proved domains' => [['nameId' => 'ada@elsewhere.example'], 'other_domain'],
        ] as $case => [$over, $check]) {
            $this->signIn($owner);
            $sent = $this->startTest($organisation);
            $this->answer($organisation, $sent['relayState'], $this->idp()->response(...$this->addressedTo($organisation, ['inResponseTo' => $sent['id'], ...$over])), '/app/settings/sign-in-rules/single-sign-on');

            $page = $this->page($owner, $organisation);
            $sentence = 'other_domain' === $check ? 'The provider signed in an address that is not at one of your proved domains.' : self::UNCHECKED;
            self::assertSame(['failed', $sentence, false], [$page['test'], $page['testFailure'], $page['testFailureFromProvider']], $case);
            self::assertSame([null, $check], $this->audited(SingleSignOnSettings::TEST_FAILED, $organisation)->getChanges()['check'] ?? null, $case);
        }

        $this->signIn($owner);
        $sent = $this->startTest($organisation);
        $this->answer($organisation, $sent['relayState'], $this->idp()->refusal($this->urls()->samlReplyUrl($this->fresh($organisation)), $sent['id'], 'User is not assigned to this application.'), '/app/settings/sign-in-rules/single-sign-on');
        $page = $this->page($owner, $organisation);
        self::assertSame(['failed', 'User is not assigned to this application.', true], [$page['test'], $page['testFailure'], $page['testFailureFromProvider']]);

        $this->send('POST', $this->path($organisation, 'on'));
        self::assertResponseStatusCodeSame(409, 'nothing switches on until a test has worked');
    }

    #[Test]
    public function signingInThroughTheProviderOpensASessionOnceAndNeverForAReplay(): void
    {
        $this->client->disableReboot();
        [, $organisation] = $this->switchedOn();
        $this->member('tunde@ire.events', 'Tunde Bakare');
        $verifier = Str\repeat('v', 64);

        [$relayState, $requestId] = $this->startSignIn('Tunde@ire.events', $verifier);
        $response = $this->idp()->response(...$this->addressedTo($organisation, ['inResponseTo' => $requestId]));
        $handle = $this->signedIn($organisation, $relayState, $response);

        $this->send('POST', '/api/auth/sso/handle', ['handle' => $handle, 'codeVerifier' => $verifier]);
        self::assertResponseStatusCodeSame(200);

        self::assertNull($this->signedIn($organisation, $relayState, $response), 'the same response again');
        self::assertSame(['said' => [null, 'replayed']], $this->audited(SingleSignIn::FAILED, $organisation)->getChanges());
    }

    #[Test]
    public function anAppsSignInOpensTheSystemBrowserAndComesBackToTheApp(): void
    {
        $this->client->disableReboot();
        [, $organisation] = $this->switchedOn();
        $this->member('tunde@ire.events', 'Tunde Bakare');
        $verifier = Str\repeat('v', 64);

        [$relayState, $requestId] = $this->startSignIn('tunde@ire.events', $verifier, toApp: true);
        $this->post($organisation, $relayState, $this->idp()->response(...$this->addressedTo($organisation, ['inResponseTo' => $requestId])));
        self::assertResponseStatusCodeSame(303);
        $location = (string) $this->client->getResponse()->headers->get('Location');
        self::assertStringStartsWith('soirely://sign-in/sso?handle=', $location);
    }

    #[Test]
    public function aFirstSignInCreatesAnAccountThatWaitsForApproval(): void
    {
        $this->client->disableReboot();
        [, $organisation] = $this->switchedOn();
        $verifier = Str\repeat('v', 64);

        [$relayState, $requestId] = $this->startSignIn('new.starter@ire.events', $verifier);
        $handle = $this->signedIn($organisation, $relayState, $this->idp()->response(...$this->addressedTo($organisation, [
            'inResponseTo' => $requestId,
            'nameIdFormat' => 'urn:oasis:names:tc:SAML:2.0:nameid-format:persistent',
            'nameId' => '00u1ab2cd3',
            'attributes' => [
                'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress' => 'New.Starter@ire.events',
                'http://schemas.microsoft.com/identity/claims/displayname' => 'New Starter',
            ],
        ])));
        $this->send('POST', '/api/auth/sso/handle', ['handle' => $handle, 'codeVerifier' => $verifier]);
        self::assertResponseStatusCodeSame(200);

        $user = self::service(UserRepository::class)->findOneByPrimaryEmailAddress('new.starter@ire.events') ?? static::fail('no account');
        self::assertSame('New Starter', $user->getName());
        self::assertTrue($user->getPrimaryEmailAddress()?->isVerified());
        self::assertSame(
            [[MembershipStatus::PendingApproval, $organisation->getId()->toRfc4122()]],
            Vec\map(self::service(MembershipRepository::class)->findAllFor($user), static fn (Membership $membership): array => [$membership->getStatus(), $membership->getOrganisation()->getId()->toRfc4122()]),
        );
    }

    #[Test]
    public function aSignInTheChecksRefuseIsAuditedWithTheCheck(): void
    {
        $this->client->disableReboot();
        [, $organisation] = $this->switchedOn();
        $this->member('tunde@ire.events', 'Tunde Bakare');

        foreach ([
            'signature' => ['signedBy' => null],
            'audience' => ['audience' => 'https://evil.example/sp'],
            'recipient' => ['recipient' => 'https://evil.example/acs'],
            'time' => ['notOnOrAfter' => new Clock()->now()->modify('-10 minutes')],
            'in_response_to' => ['inResponseTo' => '_another-request'],
            'no_address' => ['nameIdFormat' => 'urn:oasis:names:tc:SAML:2.0:nameid-format:persistent', 'attributes' => []],
        ] as $check => $over) {
            [$relayState, $requestId] = $this->startSignIn('tunde@ire.events', 'verifier');
            self::assertNull($this->signedIn($organisation, $relayState, $this->idp()->response(...$this->addressedTo($organisation, ['inResponseTo' => $requestId, ...$over]))), $check);
            self::assertSame(['said' => [null, $check]], $this->audited(SingleSignIn::FAILED, $organisation)->getChanges(), $check);
        }
    }

    #[Test]
    public function aResponseStartedAtTheProviderIsRefused(): void
    {
        $this->client->disableReboot();
        [, $organisation] = $this->switchedOn();
        $this->member('tunde@ire.events', 'Tunde Bakare');

        self::assertNull($this->signedIn($organisation, '', $this->idp()->response(...$this->addressedTo($organisation, ['inResponseTo' => null]))));
        self::assertSame(['said' => [null, 'unsolicited']], $this->audited(SingleSignIn::FAILED, $organisation)->getChanges());

        [$relayState] = $this->startSignIn('tunde@ire.events', 'verifier');
        self::assertNull($this->signedIn($organisation, $relayState, $this->idp()->response(...$this->addressedTo($organisation, ['inResponseTo' => null]))), 'a RelayState of ours does not make an unrequested response ours');
        self::assertSame(['said' => [null, 'unsolicited']], $this->audited(SingleSignIn::FAILED, $organisation)->getChanges());
    }

    #[Test]
    public function postsPastTheBudgetLeaveTheAuditLogAlone(): void
    {
        $this->client->disableReboot();
        [, $organisation] = $this->switchedOn();
        self::getContainer()->set('limiter.sso_unanswered', new RefusingRateLimiterFactory());

        self::assertNull($this->signedIn($organisation, '', $this->idp()->response(...$this->addressedTo($organisation, ['inResponseTo' => null]))));
        self::assertNull(self::service(EntityManagerInterface::class)->getRepository(AuditEntry::class)->findOneBy(['action' => SingleSignIn::FAILED, 'subjectId' => $organisation->getId()]));
    }

    #[Test]
    public function theMetadataUrlServesSoirelysSide(): void
    {
        [, $organisation] = $this->organisation('folake@ire.events', 'Ìrè Events');
        $this->client->request('GET', Str\format('/api/sso/saml/%s/metadata', $organisation->getId()->toRfc4122()));

        self::assertResponseStatusCodeSame(200);
        $xml = (string) $this->client->getResponse()->getContent();
        self::assertStringContainsString(Str\format('entityID="%s"', $this->urls()->samlEntityId($this->fresh($organisation))), $xml);
        self::assertStringContainsString(Str\format('Location="%s"', $this->urls()->samlReplyUrl($this->fresh($organisation))), $xml);
    }

    /**
     * @param array<string, mixed> $over
     *
     * @return array{string, string, array<string, mixed>}
     */
    private function addressedTo(Organisation $organisation, array $over): array
    {
        $organisation = $this->fresh($organisation);

        return [$this->urls()->samlReplyUrl($organisation), $this->urls()->samlEntityId($organisation), $over];
    }

    /** @return array{id: string, relayState: string, acs: string, issuer: string} */
    private function startTest(Organisation $organisation): array
    {
        $url = Type\string()->coerce($this->send('POST', $this->path($organisation, 'test'))['authorizationUrl'] ?? null);

        return $this->requested($url);
    }

    /** @return array{string, string} the RelayState and the request's ID */
    private function startSignIn(string $email, string $verifier, bool $toApp = false): array
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', '');
        $start = $this->send('POST', '/api/auth/sso/attempts', ['email' => $email, 'codeChallenge' => OidcExchange::challengeOf($verifier), 'returnToApp' => $toApp]);
        self::assertResponseStatusCodeSame(200);
        $sent = $this->requested(Type\string()->coerce($start['authorizationUrl'] ?? null));

        return [$sent['relayState'], $sent['id']];
    }

    /** @return array{id: string, relayState: string, acs: string, issuer: string} */
    private function requested(string $url): array
    {
        self::assertStringStartsWith(TestIdentityProvider::SIGN_ON_URL . '?', $url);
        \parse_str(Type\string()->coerce(\parse_url($url, \PHP_URL_QUERY)), $query);
        $request = Type\string()->coerce(\gzinflate(\base64_decode(Type\string()->coerce($query['SAMLRequest'] ?? null), true) ?: '') ?: '');

        return [
            'id' => self::found($request, '/ ID="([^"]+)"/'),
            'relayState' => Type\string()->coerce($query['RelayState'] ?? null),
            'acs' => self::found($request, '/AssertionConsumerServiceURL="([^"]+)"/'),
            'issuer' => self::found($request, '/<saml:Issuer>([^<]+)</'),
        ];
    }

    /** @param non-empty-string $pattern */
    private static function found(string $request, string $pattern): string
    {
        return Type\string()->coerce(Regex\first_match($request, $pattern)[1] ?? static::fail('not in the request: ' . $pattern));
    }

    /** @param non-empty-string $onTo */
    private function answer(Organisation $organisation, string $relayState, string $response, string $onTo): void
    {
        $this->post($organisation, $relayState, $response);
        self::assertResponseStatusCodeSame(303);
        self::assertStringEndsWith($onTo, (string) $this->client->getResponse()->headers->get('Location'));
    }

    private function signedIn(Organisation $organisation, string $relayState, string $response): ?string
    {
        $this->post($organisation, $relayState, $response);
        self::assertResponseStatusCodeSame(303);
        \parse_str(Type\string()->coerce(\parse_url((string) $this->client->getResponse()->headers->get('Location'), \PHP_URL_QUERY)), $back);

        return Type\nullable(Type\string())->coerce($back['handle'] ?? null);
    }

    private function post(Organisation $organisation, string $relayState, string $response): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', '');
        $this->client->request('POST', Str\format('/api/sso/saml/%s/acs', $organisation->getId()->toRfc4122()), ['SAMLResponse' => $response, 'RelayState' => $relayState]);
    }

    private function idp(): TestIdentityProvider
    {
        return TestIdentityProvider::named('okta');
    }

    private function urls(): ServiceUrls
    {
        return self::service(ServiceUrls::class);
    }

    /** @return array{User, Organisation} with Okta saved from its metadata file, not yet tested */
    private function withSamlProvider(): array
    {
        [$owner, $organisation] = $this->proved();
        $this->send('PUT', $this->path($organisation, 'provider'), ['protocol' => 'saml', 'name' => 'Okta', 'metadataXml' => $this->idp()->metadata(), 'metadataFileName' => 'okta.xml']);
        self::assertResponseStatusCodeSame(200);

        return [$owner, $organisation];
    }

    /** @return array{User, Organisation} */
    private function switchedOn(): array
    {
        [$owner, $organisation] = $this->withSamlProvider();
        $settings = self::service(SingleSignOnSettings::class);
        $settings->testWorked($settings->current($this->fresh($organisation)) ?? static::fail('nothing saved'), $this->freshUser($owner), 'folake@ire.events', 'Folake Adeyemi');
        $this->signIn($owner);
        $this->send('POST', $this->path($organisation, 'on'));
        self::assertResponseStatusCodeSame(200);

        return [$owner, $organisation];
    }

    /** @return array<string, mixed> */
    private function page(User $user, Organisation $organisation): array
    {
        $this->signIn($user);

        return $this->send('GET', $this->path($organisation));
    }

    /** @return array{User, Organisation} on Enterprise, with ire.events proved */
    private function proved(): array
    {
        [$owner, $organisation] = $this->organisation('folake@ire.events', 'Ìrè Events');
        self::service(PlanChanger::class)->change($this->fresh($organisation), Plan::Enterprise, 'Ada at Soirely', 'A test needs it.');
        $entityManager = self::service(EntityManagerInterface::class);
        $domain = new EmailDomain($this->fresh($organisation), 'ire.events', SecureRandom\string(32), new DateTimeImmutable());
        $entityManager->persist($domain);
        $entityManager->flush();
        ScriptedTxtRecordLookup::publish(EmailDomains::recordName('ire.events'), $domain->getRecordValue());
        $this->signIn($owner);
        $this->send('POST', Str\format('/api/orgs/%s/email-domains/ire.events/verify', $organisation->getId()->toRfc4122()));
        self::assertResponseStatusCodeSame(200);

        return [$owner, $organisation];
    }

    /** @return array{User, Organisation} */
    private function organisation(string $address, string $name): array
    {
        $owner = $this->member($address, 'Owner of ' . $name);
        $organisation = self::service(OrganisationFounder::class)->found($owner, $name, 'NG', 'Africa/Lagos');
        self::service(EntityManagerInterface::class)->flush();

        return [$owner, $organisation];
    }

    private function member(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function fresh(Organisation $organisation): Organisation
    {
        return self::service(EntityManagerInterface::class)->find(Organisation::class, $organisation->getId()) ?? static::fail('gone');
    }

    private function freshUser(User $user): User
    {
        return self::service(EntityManagerInterface::class)->find(User::class, $user->getId()) ?? static::fail('gone');
    }

    private function audited(string $action, Organisation $organisation): AuditEntry
    {
        return Type\instance_of(AuditEntry::class)->coerce(
            self::service(EntityManagerInterface::class)->getRepository(AuditEntry::class)->findOneBy(['action' => $action, 'subjectId' => $organisation->getId()], ['occurredAt' => 'DESC', 'id' => 'DESC']),
        );
    }

    private function path(Organisation $organisation, string $tail = ''): string
    {
        return Str\format('/api/orgs/%s/single-sign-on', $organisation->getId()->toRfc4122()) . ('' === $tail ? '' : '/' . $tail);
    }

    private function signIn(User $user): void
    {
        self::service(EntityManagerInterface::class)->flush();
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function send(string $method, string $uri, ?array $body = null): array
    {
        $this->client->request($method, $uri, server: ['CONTENT_TYPE' => 'application/json'], content: null === $body ? null : Json\encode($body));
        $content = (string) $this->client->getResponse()->getContent();

        return '' === $content ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($content));
    }
}
