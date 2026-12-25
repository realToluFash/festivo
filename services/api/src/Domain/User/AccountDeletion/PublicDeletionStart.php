<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use App\Domain\Organisation\SignInRules\SignInRules;
use App\Domain\Organisation\SingleSignOn\SingleSignIn;
use App\Domain\User\Attempts\GuardedAttempt;
use App\Domain\User\Attempts\WrongSecret;
use App\Domain\User\EmailAddressNormaliser;
use App\Domain\User\Model\DeletionSession;
use App\Domain\User\Password\PasswordResolver;
use App\Domain\User\PhoneSignIn\PhoneSignIns;
use App\Domain\User\Provider\ProviderClaims;
use App\Domain\User\SignInAttempts;
use App\Domain\User\SignInMethods\RecentProof;
use App\Domain\User\TokenIssuer;
use App\Entity\PhoneSignIn;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\IdentityProvider;
use App\Http\Exception\ApiException;
use App\Repository\ProviderIdentityRepository;
use App\Repository\UserRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use SensitiveParameter;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;

/** The public page: proves an account that exists, by a way it already signs in, and never makes, links or signs into one (sc-206806). */
final readonly class PublicDeletionStart
{
    public function __construct(
        private UserRepository $userRepository,
        private ProviderIdentityRepository $providerIdentityRepository,
        private PasswordResolver $passwordResolver,
        private GuardedAttempt $guardedAttempt,
        private RateLimiterFactoryInterface $signInIpLimiter,
        private RateLimiterFactoryInterface $signInAccountLimiter,
        private SignInRules $signInRules,
        private SingleSignIn $singleSignIn,
        private PhoneSignIns $phoneSignIns,
        private DeletionProof $deletionProof,
        private RecentProof $recentProof,
        private ClosingAccounts $closingAccounts,
        private TokenIssuer $tokenIssuer,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** On sign-in's own budgets: the same guess whichever page it is typed on. */
    public function withPassword(string $email, #[SensitiveParameter] string $password, Request $request): DeletionSession
    {
        $address = EmailAddressNormaliser::normalise($email);
        $user = $this->guardedAttempt->attempt(
            fn () => $this->entityManager->getConnection()->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))', ['key' => SignInAttempts::lockFor($address)]),
            fn (): array => [$this->signInAccountLimiter->create($address), $this->signInIpLimiter->create($request->getClientIp() ?? '')],
            function () use ($address, $password): User|WrongSecret {
                $user = $this->userRepository->findOneByPrimaryEmailAddress($address);

                if (null === $user) {
                    $this->passwordResolver->verifyAgainstNothing($password);
                }

                return null !== $user && $this->passwordResolver->verify($user, $password)
                    ? $user
                    : new WrongSecret(new ApiException(ErrorCode::InvalidCredentials, 'sign_in.credentials_invalid'));
            },
            'limits.sign_in',
        );
        $this->refuseLikeAPassword($user);

        return $this->proved($user);
    }

    /** @param array{idToken?: string, authorizationCode?: string, code?: string, codeVerifier?: string, redirectUri?: string, handle?: string, nonce?: ?string} $signIn */
    public function withProvider(IdentityProvider $provider, #[SensitiveParameter] array $signIn): DeletionSession
    {
        [$claims, $grant] = $this->deletionProof->read($provider, $signIn);
        $user = $this->ownerOf($provider, $claims) ?? throw self::noAccount();
        $this->signInRules->refuseUnderSingleSignOn($user->getPrimaryEmailAddress()?->getAddress(), $user);
        $this->deletionProof->keepApple($user, $claims, $grant);

        return $this->proved($user);
    }

    public function withSingleSignOn(#[SensitiveParameter] string $handle, #[SensitiveParameter] string $codeVerifier): DeletionSession
    {
        return $this->proved($this->singleSignIn->identify($handle, $codeVerifier)->getUser());
    }

    /** Sent whether or not anybody signs in with the number: only the right code says. */
    public function sendCode(PhoneSignIn $signIn): void
    {
        $this->phoneSignIns->send($signIn);
    }

    public function withPhone(#[SensitiveParameter] string $handle, #[SensitiveParameter] string $code): DeletionSession
    {
        $user = $this->phoneSignIns->proveForDeletion($this->phoneSignIns->find($handle), $code)
            ?? throw new ApiException(ErrorCode::NoSuchAccount, 'account.no_account_for_number');
        $this->refuseLikeAPassword($user);

        return $this->proved($user);
    }

    /** @param array<string, mixed>|null $passkey */
    public function withSecondFactor(#[SensitiveParameter] string $pendingProof, #[SensitiveParameter] ?string $code, ?array $passkey): DeletionSession
    {
        $user = $this->recentProof->holderOf($pendingProof);

        return $this->session($user, $this->recentProof->prove($user, null, null, $code, $pendingProof, $passkey));
    }

    private function proved(User $user): DeletionSession
    {
        return $this->session($user, $this->recentProof->proveWith($user, $this->clock->now()));
    }

    /** @param array{0: string, 1: DateTimeImmutable} $proof */
    private function session(User $user, #[SensitiveParameter] array $proof): DeletionSession
    {
        $this->closingAccounts->refuse($user);
        [$token, $expiresAt] = $this->tokenIssuer->issueForDeletion($user);

        return new DeletionSession($token, $expiresAt, $proof[0], $proof[1]);
    }

    /** As ProviderSignIn finds them: an identity seen before, or the account that proved the address the provider vouches for. */
    private function ownerOf(IdentityProvider $provider, ProviderClaims $claims): ?User
    {
        $known = $this->providerIdentityRepository->findOneBySubject($provider, $claims->subject);

        if (null !== $known) {
            return $known->getUser();
        }

        $owner = null === $claims->email || !$claims->emailVerified ? null : $this->userRepository->findOneByPrimaryEmailAddress($claims->email);

        return true === $owner?->getPrimaryEmailAddress()?->isVerified() ? $owner : null;
    }

    private function refuseLikeAPassword(User $user): void
    {
        $refusal = $this->signInRules->passwordRefusal($user);

        if (null !== $refusal) {
            throw $refusal;
        }
    }

    private static function noAccount(): ApiException
    {
        return new ApiException(ErrorCode::NoSuchAccount, 'account.no_account');
    }
}
