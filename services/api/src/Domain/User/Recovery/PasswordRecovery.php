<?php

declare(strict_types=1);

namespace App\Domain\User\Recovery;

use App\Domain\Organisation\SignInRules\BreakGlass;
use App\Domain\Organisation\SignInRules\SignInRules;
use App\Domain\User\Device\KnownDevices;
use App\Domain\User\Model\SecondFactorAnswer;
use App\Domain\User\Model\SignInResult;
use App\Domain\User\Password\NewPasswordRules;
use App\Domain\User\Password\PasswordResolver;
use App\Domain\User\TokenIssuer;
use App\Domain\User\TwoFactor\Passkey\Passkeys;
use App\Domain\User\TwoFactor\SecondFactorCheck;
use App\Domain\User\TwoFactor\SecondFactors;
use App\Entity\PasswordResetToken;
use App\Entity\ProviderIdentity;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\PasskeyStep;
use App\Http\Exception\ApiException;
use App\Repository\PasswordResetTokenRepository;
use App\Repository\ProviderIdentityRepository;
use App\Repository\UserRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\HttpFoundation\Request;

/** Forgotten password to a new one: a single-use link, every session ended, and this device signed in. */
final readonly class PasswordRecovery
{
    private const int TOKEN_BYTES = 32;

    public function __construct(
        private UserRepository $userRepository,
        private PasswordResetTokenRepository $passwordResetTokenRepository,
        private ProviderIdentityRepository $providerIdentityRepository,
        private NewPasswordRules $newPasswordRules,
        private PasswordResolver $passwordResolver,
        private TokenIssuer $tokenIssuer,
        private KnownDevices $knownDevices,
        private RecoveryMailer $recoveryMailer,
        private SecondFactors $secondFactors,
        private Passkeys $passkeys,
        private SecondFactorCheck $secondFactorCheck,
        private SignInRules $signInRules,
        private BreakGlass $breakGlass,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** Says nothing either way: what happens next is only ever in the inbox, so the caller cannot tell. */
    public function request(string $email, ?string $locale = null): void
    {
        $user = $this->userRepository->findOneByPrimaryEmailAddress($email);

        if (null === $user || null !== $user->getDeletionAcceptedAt()) {
            return;
        }

        $this->entityManager->wrapInTransaction(function () use ($user, $locale): void {
            if (null === $user->getPassword()) {
                $this->recoveryMailer->sendHowYouSignIn($user, $this->providerNames($user), $locale);

                return;
            }

            $plain = \bin2hex(SecureRandom\bytes(self::TOKEN_BYTES));
            $this->entityManager->persist(new PasswordResetToken($user, TokenIssuer::hash($plain), $this->clock->now()));
            $this->entityManager->flush();
            $this->recoveryMailer->sendLink($user, $plain, $locale);
        });
    }

    /** Whose link this is, so the page can say "For <address>", or why it no longer works. */
    public function check(#[SensitiveParameter] string $token): User
    {
        return $this->usable($token)->getUser();
    }

    /** Whether this link needs a code before the new password: the account has two-factor on. */
    public function asksForSecondFactor(User $user): bool
    {
        return $this->secondFactors->isOn($user);
    }

    /**
     * The sheet's options at the code step, each time with a new challenge.
     *
     * @return array<string, mixed>
     */
    public function passkeyOptions(#[SensitiveParameter] string $token): array
    {
        return $this->passkeys->requestOptions($this->usable($token)->getUser(), PasskeyStep::Reset);
    }

    /** The second factor comes first, so a link alone cannot change the password or end a session. */
    public function passSecondFactor(#[SensitiveParameter] string $token, SecondFactorAnswer $answer): void
    {
        $reset = $this->usable($token);
        $user = $reset->getUser();

        if (!$this->secondFactors->isOn($user)) {
            throw new ApiException(ErrorCode::TwoFactorOff, 'two_factor.off');
        }

        $this->secondFactorCheck->pass($user, $answer, PasskeyStep::Reset);

        $reset->passedSecondFactor($this->clock->now());
        $this->entityManager->flush();
    }

    public function reset(#[SensitiveParameter] string $token, #[SensitiveParameter] string $password, ?Request $request = null): SignInResult
    {
        $reset = $this->usable($token);
        $user = $reset->getUser();

        // A reset the rules refuse writes nothing: same password, same sessions, same link, no email.
        $refusal = $this->signInRules->passwordRefusal($user);

        if (null !== $refusal) {
            throw $refusal;
        }

        $violations = $this->newPasswordRules->violations($password);

        // A refused password leaves the link usable and the old password in place.
        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }

        $now = $this->clock->now();

        if ($this->asksForSecondFactor($user) && !$reset->hasPassedSecondFactor()) {
            throw new ApiException(ErrorCode::TwoFactorRequired, 'two_factor.code_first');
        }

        $this->entityManager->wrapInTransaction(function () use ($user, $reset, $password, $now): void {
            $user->setPassword($this->passwordResolver->hash($password));
            $reset->markUsed($now);
            $this->entityManager->flush();

            $this->passwordResetTokenRepository->spendAllFor($user, $now);
            $this->tokenIssuer->revokeAllFor($user);
            $this->entityManager->flush();
            $this->recoveryMailer->sendChanged($user, $now);
        });

        $tokens = $this->tokenIssuer->issueFor($user, $request);
        $this->breakGlass->signedIn($user, null, false, $request);
        $this->entityManager->flush();

        if (null !== $request) {
            $this->knownDevices->remember($user, $request);
        }

        return new SignInResult($user, $tokens);
    }

    private function usable(#[SensitiveParameter] string $token): PasswordResetToken
    {
        $reset = '' === $token ? null : $this->passwordResetTokenRepository->findOneByHash(TokenIssuer::hash($token));

        if (null === $reset) {
            throw new ApiException(ErrorCode::ResetLinkInvalid, 'password.reset_link_invalid');
        }

        if ($reset->isUsed()) {
            throw new ApiException(ErrorCode::ResetLinkUsed, 'password.reset_link_used');
        }

        if ($reset->isExpiredAt($this->clock->now())) {
            throw new ApiException(ErrorCode::ResetLinkExpired, 'password.reset_link_expired');
        }

        return $reset;
    }

    /** @return list<string> */
    private function providerNames(User $user): array
    {
        $names = Vec\map(
            $this->providerIdentityRepository->findBy(['user' => $user]),
            static fn (ProviderIdentity $identity): string => Str\capitalize($identity->getProvider()->value),
        );

        return [] === $names ? ['Google', 'Apple'] : Vec\unique($names);
    }
}
