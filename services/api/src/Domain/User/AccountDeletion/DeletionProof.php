<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use App\Domain\Organisation\SignInRules\SignInRules;
use App\Domain\Organisation\SingleSignOn\SingleSignIn;
use App\Domain\User\Model\AppleGrant;
use App\Domain\User\PhoneSignIn\PhoneSignIns;
use App\Domain\User\Provider\ProviderAssertion;
use App\Domain\User\Provider\ProviderClaims;
use App\Domain\User\SignInMethods\RecentProof;
use App\Entity\PhoneSignIn;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\IdentityProvider;
use App\Http\Exception\ApiException;
use App\Repository\ProviderIdentityRepository;
use DateTimeImmutable;
use Psl\Type;
use SensitiveParameter;
use Symfony\Component\Clock\ClockInterface;

/** Somebody signed in confirms it is them, by the way they sign in: password, provider, their organisation's sign-in, or a code to their own number. */
final readonly class DeletionProof
{
    public function __construct(
        private RecentProof $recentProof,
        private ProviderAssertion $providerAssertion,
        private AppleConfirmation $appleConfirmation,
        private SingleSignIn $singleSignIn,
        private PhoneSignIns $phoneSignIns,
        private SignInRules $signInRules,
        private ProviderIdentityRepository $providerIdentityRepository,
        private ClockInterface $clock,
    ) {
    }

    /** @return Type\TypeInterface<array{password?: ?string, provider?: ?IdentityProvider, providerSignIn?: array{idToken?: string, authorizationCode?: string, code?: string, codeVerifier?: string, redirectUri?: string, handle?: string, nonce?: ?string}, sso?: array{handle: string, codeVerifier: string}, phone?: array{handle: string, code: string}, code?: mixed, pendingProof?: ?string, passkey?: array<string, mixed>}> */
    public static function shape(): Type\TypeInterface
    {
        return Type\shape([
            'password' => Type\optional(Type\nullable(Type\string())),
            'provider' => Type\optional(Type\nullable(Type\backed_enum(IdentityProvider::class))),
            'providerSignIn' => Type\optional(AppleConfirmation::shape()),
            'sso' => Type\optional(Type\shape(['handle' => Type\string(), 'codeVerifier' => Type\string()])),
            'phone' => Type\optional(Type\shape(['handle' => Type\string(), 'code' => Type\string()])),
            'code' => Type\optional(Type\mixed()),
            'pendingProof' => Type\optional(Type\nullable(Type\string())),
            'passkey' => Type\optional(Type\dict(Type\string(), Type\mixed())),
        ]);
    }

    /**
     * @param array{password?: ?string, provider?: ?IdentityProvider, providerSignIn?: array{idToken?: string, authorizationCode?: string, code?: string, codeVerifier?: string, redirectUri?: string, handle?: string, nonce?: ?string}, sso?: array{handle: string, codeVerifier: string}, phone?: array{handle: string, code: string}, pendingProof?: ?string, passkey?: array<string, mixed>, ...} $sent
     *
     * @return array{0: string, 1: DateTimeImmutable} as RecentProof::prove
     */
    public function prove(User $user, #[SensitiveParameter] array $sent, #[SensitiveParameter] ?string $code): array
    {
        $passkey = $sent['passkey'] ?? null;

        if (null === ($sent['pendingProof'] ?? null)) {
            if (isset($sent['sso'])) {
                $this->requireNoPassword($user);
                $this->requireSame($user, $this->singleSignIn->identify($sent['sso']['handle'], $sent['sso']['codeVerifier'])->getUser());

                return $this->recentProof->proveWith($user, $this->clock->now(), $code, $passkey);
            }

            if (isset($sent['phone'])) {
                $this->requirePhoneOnly($user);
                $this->requireSame($user, $this->phoneSignIns->proveForDeletion($this->phoneSignIns->find($sent['phone']['handle']), $sent['phone']['code']));

                return $this->recentProof->proveWith($user, $this->clock->now(), $code, $passkey);
            }
        }

        $provider = $sent['provider'] ?? null;
        $claims = null;

        if (null !== $provider) {
            [$claims, $grant] = $this->read($provider, $sent['providerSignIn'] ?? []);
            $this->keepApple($user, $claims, $grant);
        }

        return $this->recentProof->prove($user, $sent['password'] ?? null, null === $provider || null === $claims ? null : [$provider, $claims], $code, $sent['pendingProof'] ?? null, $passkey);
    }

    /**
     * @param array{idToken?: string, authorizationCode?: string, code?: string, codeVerifier?: string, redirectUri?: string, handle?: string, nonce?: ?string} $signIn
     *
     * @return array{0: ProviderClaims, 1: ?AppleGrant}
     */
    public function read(IdentityProvider $provider, #[SensitiveParameter] array $signIn): array
    {
        if (IdentityProvider::Apple === $provider && !(isset($signIn['idToken']) && !isset($signIn['authorizationCode']))) {
            $read = $this->appleConfirmation->read($signIn);

            return [$read['claims'], $read['grant']];
        }

        unset($signIn['authorizationCode']);

        return [$this->providerAssertion->claims($provider, $signIn), null];
    }

    public function keepApple(User $user, ProviderClaims $claims, ?AppleGrant $grant): void
    {
        $linked = null === $grant ? null : $this->providerIdentityRepository->findOneBySubject(IdentityProvider::Apple, $claims->subject);

        if (null !== $grant && true === $linked?->getUser()->getId()->equals($user->getId())) {
            $this->appleConfirmation->keep($user, $claims, $grant);
        }
    }

    public function sendCode(User $user, #[SensitiveParameter] string $handleHash, string $locale): void
    {
        $this->requirePhoneOnly($user);
        $phone = $user->getPrimaryPhoneNumber();
        $this->phoneSignIns->send(PhoneSignIn::forDeletion($handleHash, $phone?->getNumber() ?? '', $phone?->getCountryCode(), $locale, $this->clock->now()));
    }

    private function requirePhoneOnly(User $user): void
    {
        $this->requireNoPassword($user);
        $address = $user->getPrimaryEmailAddress()?->getAddress();

        if (
            true !== $user->getPrimaryPhoneNumber()?->isVerified()
            || $this->signInRules->isLinked($user)
            || (null !== $address && null !== $this->signInRules->singleSignOnRefusal($address, $user))
        ) {
            throw new ApiException(ErrorCode::InvalidCredentials, 'proof.sign_in_again');
        }
    }

    private function requireNoPassword(User $user): void
    {
        if (null !== $user->getPassword()) {
            throw new ApiException(ErrorCode::InvalidCredentials, 'proof.sign_in_again');
        }
    }

    private function requireSame(User $user, ?User $proved): void
    {
        if (true !== $proved?->getId()->equals($user->getId())) {
            throw new ApiException(ErrorCode::InvalidCredentials, 'account.another_account');
        }
    }
}
