<?php

declare(strict_types=1);

namespace App\Domain\Organisation\SingleSignOn;

use App\Audit\Auditor;
use App\Domain\Organisation\DomainJoining\JoinRequester;
use App\Domain\Organisation\Interfaces\OrganisationIdTokenInterface;
use App\Domain\Organisation\Interfaces\SamlSignOnInterface;
use App\Domain\Organisation\SingleSignOn\Model\ProviderAnswer;
use App\Domain\Organisation\SingleSignOn\Model\SingleSignOnStart;
use App\Domain\Organisation\SingleSignOn\Model\SingleSignOnTarget;
use App\Domain\User\Device\KnownDevices;
use App\Domain\User\Model\IssuedChallenge;
use App\Domain\User\Model\IssuedTokens;
use App\Domain\User\TokenIssuer;
use App\Domain\User\TwoFactor\SignInGate;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\SsoAttempt;
use App\Entity\SsoHandoff;
use App\Entity\SsoProvider;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\SsoProtocol;
use App\Http\Exception\ApiException;
use App\Repository\EmailDomainRepository;
use App\Repository\SsoAttemptRepository;
use App\Repository\SsoHandoffRepository;
use App\Repository\SsoProviderRepository;
use App\Repository\UserRepository;
use DateInterval;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\HttpFoundation\Request;

/** Signing in through an organisation's identity provider (sc-610, sc-107455): start, the provider's answer, then the client's one-time handle. */
final readonly class SingleSignIn
{
    public const string FAILED = 'sso.sign_in_failed';

    private const string ATTEMPT_LIFETIME = 'PT10M';

    private const string HANDLE_LIFETIME = 'PT60S';

    /** Leads an app's state. Only the hash of the whole state is kept, so it cannot be added or taken off on the way. */
    public const string APP_STATE = 'app.';

    public function __construct(
        private OidcExchange $oidcExchange,
        private SamlSignOnInterface $samlSignOn,
        private SingleSignOnSettings $settings,
        #[SensitiveParameter]
        private OrganisationIdTokenInterface $organisationIdToken,
        private EmailDomainRepository $emailDomainRepository,
        private SsoProviderRepository $ssoProviderRepository,
        private SsoAttemptRepository $ssoAttemptRepository,
        private SsoHandoffRepository $ssoHandoffRepository,
        private UserRepository $userRepository,
        private SignInGate $signInGate,
        private UserRegistrar $userRegistrar,
        private JoinRequester $joinRequester,
        private KnownDevices $knownDevices,
        private Auditor $auditor,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    public function lookUp(string $email): SingleSignOnTarget
    {
        $provider = $this->liveFor($email);

        return new SingleSignOnTarget($provider->getOrganisation()->getName(), $provider->getName());
    }

    public function start(string $email, string $clientChallenge, bool $toApp = false, bool $forDeletion = false): SingleSignOnStart
    {
        $provider = $this->liveFor($email);

        if ('' === $clientChallenge || Str\length($clientChallenge) > 128) {
            throw ApiException::notFound('sso.not_set_up');
        }

        $state = ($toApp ? self::APP_STATE : '') . OidcExchange::random();
        $expiresAt = $this->clock->now()->add(new DateInterval(self::ATTEMPT_LIFETIME));

        if (SsoProtocol::Saml === $provider->getProtocol()) {
            [$url, $requestId] = $this->samlSignOn->signInUrl($provider, $state);
            $this->entityManager->persist(new SsoAttempt($provider, null, TokenIssuer::hash($state), $requestId, '', $expiresAt, $clientChallenge, $forDeletion));
        } else {
            $nonce = OidcExchange::random();
            $verifier = OidcExchange::random();
            $url = $this->oidcExchange->authorizationUrl($provider, $state, $nonce, $verifier);
            $this->entityManager->persist(new SsoAttempt($provider, null, TokenIssuer::hash($state), $nonce, $verifier, $expiresAt, $clientChallenge, $forDeletion));
        }

        $this->entityManager->flush();

        return new SingleSignOnStart($url, $provider->getOrganisation()->getName(), $provider->getName());
    }

    /** The same answer for every address at a domain, account or not (sc-55). */
    private function liveFor(string $email): SsoProvider
    {
        $domain = Str\lowercase(Str\after_last(Str\trim($email), '@') ?? '');
        $organisation = $this->emailDomainRepository->findProvedOf($domain)?->getOrganisation();
        $provider = null === $organisation ? null : $this->ssoProviderRepository->findLive($organisation);

        if (null === $provider) {
            throw ApiException::notFound('sso.not_set_up');
        }

        return $provider;
    }

    public static function isForApp(string $state): bool
    {
        return Str\starts_with($state, self::APP_STATE);
    }

    /** The one-time handle for the client, or null when the sign-in failed, which is audited. */
    public function receive(SsoAttempt $attempt, #[SensitiveParameter] ?string $code, ?string $providerSaid, Request $request): ?string
    {
        $provider = $attempt->getProvider();
        $organisation = $provider->getOrganisation();
        $clientChallenge = $attempt->getClientChallenge();

        if (null === $clientChallenge || !$this->ssoAttemptRepository->claim($attempt)) {
            return null;
        }

        if (!$attempt->isOpenAt($this->clock->now())) {
            return $this->failed($organisation, 'expired');
        }

        if (null !== $providerSaid || null === $code) {
            return $this->failed($organisation, $providerSaid ?? 'no_code');
        }

        $idToken = $this->oidcExchange->redeem($provider, $code, $attempt->getCodeVerifier())['id_token'] ?? null;
        $answer = null === $idToken ? null : $this->organisationIdToken->read($provider, $idToken, $attempt->getNonce());

        if (null === $answer) {
            return $this->failed($organisation, null === $idToken ? 'no_token' : 'unchecked');
        }

        return $this->signIn($attempt, $clientChallenge, $answer, $request);
    }

    /** A SAML provider's answer, posted to the Reply URL; accepted once, and only in response to the request this attempt sent. */
    public function receiveSaml(SsoAttempt $attempt, #[SensitiveParameter] string $samlResponse, Request $request): ?string
    {
        $provider = $attempt->getProvider();
        $organisation = $provider->getOrganisation();
        $clientChallenge = $attempt->getClientChallenge();

        if (null === $clientChallenge) {
            return null;
        }

        if (!$this->ssoAttemptRepository->claim($attempt)) {
            return $this->failed($organisation, 'replayed');
        }

        if (!$attempt->isOpenAt($this->clock->now())) {
            return $this->failed($organisation, 'expired');
        }

        $outcome = $this->samlSignOn->read($provider, $samlResponse, $attempt->getSamlRequestId());

        if (null === $outcome->answer) {
            return $this->failed($organisation, $outcome->providerSaid ?? $outcome->refusedBy ?? 'unchecked');
        }

        return $this->signIn($attempt, $clientChallenge, $outcome->answer, $request);
    }

    /** A SAML response that answers no open sign-in of Soirely's: started at the provider, or sent again once answered. */
    public function refuseUnanswerable(Organisation $organisation, bool $sentAgain): void
    {
        $this->failed($organisation, $sentAgain ? 'replayed' : 'unsolicited');
    }

    private function signIn(SsoAttempt $attempt, string $clientChallenge, ProviderAnswer $answer, Request $request): ?string
    {
        $provider = $attempt->getProvider();
        $organisation = $provider->getOrganisation();
        $email = Str\lowercase($answer->email ?? '');

        // Only the organisation's own domains: its provider must never sign anybody else's account in.
        if (!Iter\contains($this->settings->domains($organisation), Str\after_last($email, '@') ?? '')) {
            return $this->failed($organisation, 'other_domain');
        }

        $user = $this->userRepository->findOneByPrimaryEmailAddress($email);

        $handle = OidcExchange::random();
        $handOff = function (User $user, bool $opensAccount) use ($provider, $handle, $clientChallenge): void {
            $this->entityManager->persist(new SsoHandoff($provider, $user, TokenIssuer::hash($handle), $clientChallenge, $this->clock->now()->add(new DateInterval(self::HANDLE_LIFETIME)), $opensAccount));
        };

        if (null !== $user && true === $user->getPrimaryEmailAddress()?->isVerified()) {
            $handOff($user, false);
            $this->entityManager->flush();

            return $handle;
        }

        // Deleting an account must not first make one (sc-206806).
        if ($attempt->isForDeletion()) {
            return $this->failed($organisation, 'no_account');
        }

        // Somebody's proved address, but not their primary one: neither theirs to sign in by (sc-55) nor free for a new account.
        if ($this->userRegistrar->isTaken($email)) {
            return $this->failed($organisation, 'address_not_primary');
        }

        // The provider says who they are, not what they may see: the membership waits for approval (sc-392).
        $this->userRegistrar->registerFromSingleSignOn($email, $answer->name, $request, function (User $created) use ($organisation, $handOff): void {
            $this->joinRequester->askAs($created, $organisation);
            $handOff($created, true);
        });

        return $handle;
    }

    /** @return array{User, IssuedTokens|IssuedChallenge} once, within the minute, with the verifier that started it */
    public function exchange(#[SensitiveParameter] string $handle, #[SensitiveParameter] string $clientVerifier, Request $request): array
    {
        $handoff = $this->identify($handle, $clientVerifier);
        $user = $handoff->getUser();

        // The device that opens the account is no news to its owner.
        if ($handoff->opensAccount()) {
            $this->knownDevices->remember($user, $request);
        }

        return [$user, $this->signInGate->admit($user, $request, bySingleSignOn: true)];
    }

    /** Whom the provider vouched for, with no session: spends the handle as `exchange` does. */
    public function identify(#[SensitiveParameter] string $handle, #[SensitiveParameter] string $clientVerifier): SsoHandoff
    {
        $handoff = '' === $handle ? null : $this->ssoHandoffRepository->findOneBy(['handleHash' => TokenIssuer::hash($handle)]);

        if (
            null === $handoff
            || !$handoff->isOpenAt($this->clock->now())
            || !\hash_equals($handoff->getClientChallenge(), OidcExchange::challengeOf($clientVerifier))
            || !$this->ssoHandoffRepository->claim($handoff)
        ) {
            throw new ApiException(ErrorCode::OAuthTokenInvalid, 'provider.unchecked');
        }

        return $handoff;
    }

    private function failed(Organisation $organisation, string $why): null
    {
        $this->auditor->record(self::FAILED, SingleSignOnSettings::SUBJECT, $organisation->getId(), changes: ['said' => [null, Str\truncate($why, 0, 500)]]);
        $this->entityManager->flush();

        return null;
    }
}
