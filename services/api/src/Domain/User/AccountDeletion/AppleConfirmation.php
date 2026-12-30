<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use App\Domain\User\Interfaces\AppleGrantsInterface;
use App\Domain\User\Interfaces\IdTokenVerifierInterface;
use App\Domain\User\Model\AppleGrant;
use App\Domain\User\Provider\ProviderAppReturn;
use App\Domain\User\Provider\ProviderClaims;
use App\Domain\User\TwoFactor\SecretBox;
use App\Entity\AppleAuthorisation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\IdentityProvider;
use App\Http\Exception\ApiException;
use App\Repository\AppleAuthorisationRepository;
use App\Repository\ProviderIdentityRepository;
use DateInterval;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Type;
use Symfony\Component\Clock\ClockInterface;

/** Continue with Apple while deleting an account: who it was, and an authorisation Soirely can hand back to be revoked. */
final readonly class AppleConfirmation
{
    /** As long as the deletion session it is given in. */
    private const string KEPT_FOR = 'PT30M';

    public function __construct(
        private AppleGrantsInterface $appleGrants,
        private IdTokenVerifierInterface $idTokenVerifier,
        private ProviderAppReturn $providerAppReturn,
        private ProviderIdentityRepository $providerIdentityRepository,
        private AppleAuthorisationRepository $appleAuthorisationRepository,
        private SecretBox $secretBox,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** @return Type\TypeInterface<array{idToken?: string, authorizationCode?: string, code?: string, codeVerifier?: string, redirectUri?: string, handle?: string, nonce?: ?string}> as ProviderAssertion's, with the code the native sheet gives beside its token */
    public static function shape(): Type\TypeInterface
    {
        return Type\shape([
            'idToken' => Type\optional(Type\string()),
            'authorizationCode' => Type\optional(Type\string()),
            'code' => Type\optional(Type\string()),
            'codeVerifier' => Type\optional(Type\string()),
            'redirectUri' => Type\optional(Type\string()),
            'handle' => Type\optional(Type\string()),
            'nonce' => Type\optional(Type\nullable(Type\string())),
        ]);
    }

    /**
     * @param array{idToken?: string, authorizationCode?: string, code?: string, codeVerifier?: string, redirectUri?: string, handle?: string, nonce?: ?string} $sent
     *
     * @return array{claims: ProviderClaims, grant: AppleGrant}
     */
    public function read(array $sent): array
    {
        $nonce = $sent['nonce'] ?? null;

        if (isset($sent['idToken'], $sent['authorizationCode'])) {
            // The token first: only the one the sheet gave carries the nonce this client chose.
            $claims = $this->idTokenVerifier->verify(IdentityProvider::Apple, $sent['idToken'], $nonce);
            $grant = $this->appleGrants->redeem($sent['authorizationCode']);

            if ($this->idTokenVerifier->verify(IdentityProvider::Apple, $grant->idToken, $nonce)->subject !== $claims->subject) {
                throw new ApiException(ErrorCode::OAuthTokenInvalid, 'provider.unchecked');
            }

            return ['claims' => $claims, 'grant' => $grant];
        }

        $grant = match (true) {
            isset($sent['handle'], $sent['codeVerifier']) => $this->appleGrants->redeem(
                $this->providerAppReturn->spend(IdentityProvider::Apple, $sent['handle'], $sent['codeVerifier'], $sent['redirectUri'] ?? null)[0],
                $sent['codeVerifier'],
                $this->providerAppReturn->returnUri(IdentityProvider::Apple),
            ),
            isset($sent['code'], $sent['codeVerifier'], $sent['redirectUri']) => $this->appleGrants->redeem($sent['code'], $sent['codeVerifier'], $sent['redirectUri']),
            default => throw new ApiException(ErrorCode::BadRequest, 'provider.token_code_or_handle'),
        };

        return ['claims' => $this->idTokenVerifier->verify(IdentityProvider::Apple, $grant->idToken, $nonce), 'grant' => $grant];
    }

    /** Refused for any Apple Account but the one that signs this account in. */
    public function keep(User $user, ProviderClaims $claims, AppleGrant $grant): void
    {
        $identity = $this->providerIdentityRepository->findOneBySubject(IdentityProvider::Apple, $claims->subject);

        if (true !== $identity?->getUser()->getId()->equals($user->getId())) {
            throw new ApiException(ErrorCode::InvalidCredentials, 'account.another_apple_account');
        }

        $this->discard($user);
        $this->entityManager->persist(new AppleAuthorisation($user, $grant->clientId, $this->secretBox->seal($grant->refreshToken), $this->clock->now()->add(new DateInterval(self::KEPT_FOR))));
        $this->entityManager->flush();
    }

    public function held(User $user): ?AppleAuthorisation
    {
        $held = $this->appleAuthorisationRepository->findOneFor($user);

        return null === $held || $held->getExpiresAt() <= $this->clock->now() ? null : $held;
    }

    /** Forgotten here and left alone at Apple: the person still signs in with it. */
    public function discard(User $user): void
    {
        $this->entityManager
            ->createQuery('DELETE FROM ' . AppleAuthorisation::class . ' a WHERE a.user = :user')
            ->setParameter('user', $user)
            ->execute();
    }

    public function discardExpired(): int
    {
        return Type\int()->coerce(
            $this->entityManager
                ->createQuery('DELETE FROM ' . AppleAuthorisation::class . ' a WHERE a.expiresAt <= :now')
                ->setParameter('now', $this->clock->now(), Types::DATETIME_IMMUTABLE)
                ->execute(),
        );
    }
}
