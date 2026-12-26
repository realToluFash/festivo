<?php

declare(strict_types=1);

namespace App\Domain\User;

use App\Domain\Staff\Link\StaffLinkGrants;
use App\Domain\User\Model\IssuedTokens;
use App\Domain\User\Model\SessionsEnded;
use App\Entity\RefreshToken;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\IdentityProvider;
use App\Http\Access\PaddleReviewAccess;
use App\Http\Exception\ApiException;
use DateInterval;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Psl\Iter;
use Psl\Math;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\EventDispatcher\EventDispatcherInterface;

final readonly class TokenIssuer
{
    /** OpenID Connect's session id claim: the refresh chain, which every access token of the session shares. */
    public const string SESSION_CLAIM = 'sid';

    public const string DELETION_CLAIM = 'account_deletion';

    private const int DELETION_MINUTES = 30;
    private const int REFRESH_BYTES = 32;

    /** The User-Agent column, which a client can otherwise exceed at will. */
    private const int USER_AGENT_LENGTH = 255;

    public function __construct(
        private JWTTokenManagerInterface $jwtTokenManager,
        private EntityManagerInterface $entityManager,
        private RevokedSessions $revokedSessions,
        private EventDispatcherInterface $eventDispatcher,
        #[Autowire(param: 'app.refresh_token_ttl')]
        private int $refreshTokenTtl,
        #[Autowire(env: 'int:JWT_TOKEN_TTL')]
        private int $accessTokenTtl,
        private StaffLinkGrants $staffLinkGrants,
        private ClockInterface $clock,
        private PaddleReviewAccess $paddleReviewAccess,
        #[Autowire('%kernel.secret%')]
        #[SensitiveParameter]
        private string $secret,
    ) {
    }

    /** The caller flushes. `$signedInWith` is the provider the sign-in came through, null for a password; `$endsWithGrants` for a browser signed in by phone code (sc-4235). */
    public function issueFor(User $user, ?Request $request = null, ?IdentityProvider $signedInWith = null, bool $endsWithGrants = false, bool $bySingleSignOn = false): IssuedTokens
    {
        $this->paddleReviewAccess->requireAccount($user);
        self::refuseClosing($user);

        return $this->issue($user, null, $request, $signedInWith, $endsWithGrants, $bySingleSignOn);
    }

    /** The caller flushes, so the revocation and the new row commit together. `$successor` is successorFor()'s, null for a random one. */
    public function rotate(RefreshToken $used, ?Request $request = null, #[SensitiveParameter] ?string $successor = null): IssuedTokens
    {
        $this->paddleReviewAccess->requireAccount($used->getUser());
        self::refuseClosing($used->getUser());
        $used->setRevokedAt(new DateTimeImmutable());

        return $this->issue($used->getUser(), $used->getChainId(), $request, $used->getSignedInWith(), $used->endsWithGrants(), $used->isBySingleSignOn(), $successor);
    }

    /** The answer to a renewal whose first answer never arrived (sc-211559): the same refresh token, with a new access token. */
    public function answerAgain(RefreshToken $issued, #[SensitiveParameter] string $plain): IssuedTokens
    {
        $this->paddleReviewAccess->requireAccount($issued->getUser());
        self::refuseClosing($issued->getUser());

        return $this->answer($issued, $plain);
    }

    /** Derived, so a retry finds the token its first try was issued, and only with both the spent token and the renewal's key. */
    public function successorFor(#[SensitiveParameter] string $plain, #[SensitiveParameter] string $renewal): string
    {
        return \hash_hmac('sha256', 'refresh-successor:' . $plain . ':' . $renewal, $this->secret);
    }

    /**
     * For somebody who proved the account from the public page (sc-206806): it opens only what OpenToAccountDeletion marks, and nothing renews it.
     *
     * @return array{0: string, 1: DateTimeImmutable}
     */
    public function issueForDeletion(User $user): array
    {
        $this->paddleReviewAccess->requireAccount($user);
        self::refuseClosing($user);
        $expiresAt = $this->clock->now()->modify('+' . self::DELETION_MINUTES . ' minutes');

        return [
            $this->jwtTokenManager->createFromPayload($user, [self::SESSION_CLAIM => Uuid::v7()->toRfc4122(), self::DELETION_CLAIM => true, 'exp' => $expiresAt->getTimestamp()]),
            $expiresAt,
        ];
    }

    /** One session, ended from the devices list. The caller flushes. */
    public function end(RefreshToken $session): void
    {
        if (null !== $session->getRevokedAt()) {
            return;
        }

        $session->setRevokedAt(new DateTimeImmutable());
        $this->ended($session->getChainId());
    }

    /** Until the transaction ends: a sign-out landing mid-refresh would otherwise miss the token that refresh issues. */
    public function holdChain(#[SensitiveParameter] RefreshToken $token): void
    {
        $this->entityManager->getConnection()->executeStatement(
            'SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))',
            ['key' => self::lockFor($token->getChainId())],
        );
        $this->entityManager->refresh($token);
    }

    public static function lockFor(Uuid $chain): string
    {
        return 'refresh-chain:' . $chain->toRfc4122();
    }

    /**
     * All of them, since revoking one leaves the thief the newest. Bypasses the UnitOfWork: loaded tokens go stale.
     *
     * @return int how many were still live
     */
    public function revokeChain(#[SensitiveParameter] RefreshToken $token): int
    {
        $revoked = $this->entityManager
            ->createQuery(
                'UPDATE ' . RefreshToken::class . ' t SET t.revokedAt = :now'
                . ' WHERE t.chainId = :chain AND t.revokedAt IS NULL',
            )
            ->setParameter('now', new DateTimeImmutable(), Types::DATETIME_IMMUTABLE)
            ->setParameter('chain', $token->getChainId(), UuidType::NAME)
            ->execute();

        $this->ended($token->getChainId());

        return Type\int()->coerce($revoked);
    }

    /** Every session the account has, on every device: a new password means nobody stays in on the old one. */
    public function revokeAllFor(User $user): void
    {
        $this->revokeLive($user);
    }

    /**
     * Every session that a sign-in through this provider started: unlinking it signs those devices out.
     *
     * @return list<Uuid> the chains of the live sessions it ended
     */
    public function revokeSignedInWith(User $user, IdentityProvider $provider): array
    {
        return $this->endLive($user, null, $provider);
    }

    /** Linking is a sign-in with the provider, so a password session that links one counts as opened through it from then on (sc-69). */
    public function markSignedInWith(User $user, Uuid $chainId, IdentityProvider $provider): void
    {
        $this->entityManager
            ->createQuery(
                'UPDATE ' . RefreshToken::class . ' t SET t.signedInWith = :provider'
                . ' WHERE t.chainId = :chain AND t.user = :user AND t.revokedAt IS NULL AND t.signedInWith IS NULL',
            )
            ->setParameter('provider', $provider->value)
            ->setParameter('chain', $chainId, UuidType::NAME)
            ->setParameter('user', $user->getId(), UuidType::NAME)
            ->execute();
    }

    /**
     * Every session but the one named, if it is this account's: the shared piece for sc-115 and sc-116.
     *
     * @return list<Uuid> the chains of the live sessions it ended
     */
    public function revokeAllExcept(User $user, ?Uuid $keep): array
    {
        $kept = null === $keep ? null : $this->entityManager->find(RefreshToken::class, $keep);

        return $this->endLive($user, null !== $kept && $kept->getUser()->getId()->equals($user->getId()) ? $kept->getChainId() : null);
    }

    /** SHA-256, not a password hash: 256 bits of randomness has nothing to brute-force. */
    public static function hash(string $plain): string
    {
        return \hash('sha256', $plain);
    }

    /** When a session that ends with its account's grants ends (sc-4235): a moment already passed once none is live. */
    public function grantsEndFor(User $user): DateTimeImmutable
    {
        return $this->staffLinkGrants->lastEndFor($user) ?? new DateTimeImmutable('-1 second');
    }

    /** When a session ends, if it is one that ends with its account's grants; null for one that does not, as the app's. */
    public function endsAt(?RefreshToken $session, User $user): ?DateTimeImmutable
    {
        return true === $session?->endsWithGrants() ? $this->grantsEndFor($user) : null;
    }

    private function issue(User $user, ?Uuid $chainId, ?Request $request, ?IdentityProvider $signedInWith, bool $endsWithGrants, bool $bySingleSignOn, #[SensitiveParameter] ?string $plain = null): IssuedTokens
    {
        $plain ??= \bin2hex(SecureRandom\bytes(self::REFRESH_BYTES));

        $token = new RefreshToken(
            $user,
            self::hash($plain),
            new DateTimeImmutable()->add(new DateInterval(Str\format('PT%dS', $this->refreshTokenTtl))),
            $chainId,
            self::truncate($request?->headers->get('User-Agent')),
            $request?->getClientIp(),
            $signedInWith,
            $endsWithGrants,
            $bySingleSignOn,
        );

        $this->entityManager->persist($token);

        return $this->answer($token, $plain);
    }

    private function answer(#[\SensitiveParameter] RefreshToken $token, #[SensitiveParameter] string $plain): IssuedTokens
    {
        $user = $token->getUser();
        $claims = [self::SESSION_CLAIM => $token->getChainId()->toRfc4122()];

        // Never outliving the last grant's window, even by an access token's 15 minutes. With none live yet, a door code behind
        // two-factor takes its grant on the signed-in redeem just after, so the token keeps its usual life and a refresh ends it.
        $end = $token->endsWithGrants() ? $this->staffLinkGrants->lastEndFor($user) : null;

        if (null !== $end) {
            $claims['exp'] = Math\minva($end->getTimestamp(), $this->clock->now()->getTimestamp() + $this->accessTokenTtl);
        }

        return new IssuedTokens(
            $this->jwtTokenManager->createFromPayload($user, $claims),
            $plain,
            $token->getExpiresAt(),
            $token->getId(),
        );
    }

    /** @return int how many live sessions ended */
    private function revokeLive(User $user, ?Uuid $keepChain = null, ?IdentityProvider $signedInWith = null): int
    {
        return Iter\count($this->endLive($user, $keepChain, $signedInWith));
    }

    /**
     * SQL rather than DQL for RETURNING: the chains it ended are the ones the revoked list needs.
     *
     * @return list<Uuid> the chains of the live sessions it ended
     */
    private function endLive(User $user, ?Uuid $keepChain = null, ?IdentityProvider $signedInWith = null): array
    {
        $sql = <<<'SQL'
            UPDATE refresh_tokens
               SET revoked_at = :now
             WHERE user_id = :user
               AND revoked_at IS NULL
               AND expires_at > :now
               AND (CAST(:keep AS UUID) IS NULL OR chain_id <> :keep)
               AND (CAST(:provider AS VARCHAR) IS NULL OR signed_in_with = :provider)
            RETURNING chain_id
            SQL;

        $chains = $this->entityManager->getConnection()->executeQuery(
            $sql,
            ['now' => new DateTimeImmutable(), 'user' => $user->getId(), 'keep' => $keepChain, 'provider' => $signedInWith?->value],
            ['now' => Types::DATETIME_IMMUTABLE, 'user' => UuidType::NAME, 'keep' => UuidType::NAME, 'provider' => Types::STRING],
        )->fetchFirstColumn();

        $ended = Vec\map(
            $chains,
            static fn (mixed $chain): Uuid => Uuid::fromString(Type\string()->coerce($chain)),
        );
        $this->ended(...$ended);

        return $ended;
    }

    /** The last line behind every way in: each has already refused it in its own words. */
    private static function refuseClosing(User $user): void
    {
        if (null !== $user->getDeletionAcceptedAt()) {
            throw new ApiException(ErrorCode::Unauthenticated, 'sign_in.session_ended');
        }
    }

    private static function truncate(?string $userAgent): ?string
    {
        if (null === $userAgent || '' === $userAgent) {
            return null;
        }

        return Str\slice($userAgent, 0, self::USER_AGENT_LENGTH);
    }

    /** A session that ends takes its access tokens with it, and whatever another scope keeps for it (a device's push). */
    private function ended(Uuid ...$chains): void
    {
        $this->revokedSessions->add(...$chains);
        $this->eventDispatcher->dispatch(new SessionsEnded(...$chains));
    }
}
