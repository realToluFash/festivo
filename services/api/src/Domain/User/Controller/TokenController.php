<?php

declare(strict_types=1);

namespace App\Domain\User\Controller;

use App\Domain\Organisation\SignInRules\SignInRules;
use App\Domain\User\Http\IssuedTokensResponse;
use App\Domain\User\Model\IssuedTokens;
use App\Domain\User\TokenIssuer;
use App\Entity\RefreshToken;
use App\Enum\ErrorCode;
use App\Enum\RefreshTokenDelivery;
use App\Http\Access\Policy\PublicAccess;
use App\Http\Exception\ApiException;
use App\Http\Exception\ShapeRefusal;
use App\Http\Input;
use App\Http\RefreshTokenCookies;
use App\Repository\RefreshTokenRepository;
use DateInterval;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use SensitiveParameter;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Contracts\Translation\TranslatorInterface;

#[PublicAccess]
final class TokenController
{
    public function __construct(
        private readonly RefreshTokenRepository $refreshTokenRepository,
        private readonly TokenIssuer $tokenIssuer,
        private readonly EntityManagerInterface $entityManager,
        private readonly LoggerInterface $logger,
        private readonly SignInRules $signInRules,
        private readonly ClockInterface $clock,
        private readonly TranslatorInterface $translator,
    ) {
    }

    #[Route('/api/auth/refresh', name: 'auth_refresh', methods: ['POST'])]
    public function refresh(Request $request): JsonResponse
    {
        $body = self::parse($request);
        $delivery = $body['refreshTokenIn'] ?? RefreshTokenDelivery::Body;

        $plain = $this->presented($request, $body, $delivery) ?? throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
        $token = $this->find($plain);
        $successor = isset($body['renewal']) ? $this->tokenIssuer->successorFor($plain, $body['renewal']) : null;

        // Returned rather than thrown, so the transaction keeps the chain it ended on the way to the refusal.
        $issued = $this->entityManager->wrapInTransaction(fn (): IssuedTokens|ApiException => $this->rotate($token, $request, $successor));

        if ($issued instanceof ApiException) {
            throw $issued;
        }

        return new IssuedTokensResponse($issued, $delivery, $request);
    }

    #[Route('/api/auth/logout', name: 'auth_logout', methods: ['POST'])]
    public function signOut(Request $request): JsonResponse
    {
        $body = self::parse($request);
        $delivery = $body['refreshTokenIn'] ?? RefreshTokenDelivery::Body;
        $plain = $this->presented($request, $body, $delivery);

        $response = new JsonResponse(null, Response::HTTP_NO_CONTENT);

        if (RefreshTokenDelivery::Cookie === $delivery) {
            RefreshTokenCookies::clearOn($response, $request);
        }

        if (null === $plain) {
            return $response;
        }

        $token = $this->find($plain);

        $this->entityManager->wrapInTransaction(function () use ($token): void {
            $this->tokenIssuer->holdChain($token);
            $this->tokenIssuer->revokeChain($token);
        });

        return $response;
    }

    private function rotate(#[SensitiveParameter] RefreshToken $token, Request $request, #[SensitiveParameter] ?string $successor): IssuedTokens|ApiException
    {
        $this->tokenIssuer->holdChain($token);
        $unanswered = null === $token->getRevokedAt() ? null : $this->unusedSuccessor($successor);

        if (null !== $token->getRevokedAt() && null === $unanswered) {
            // A chain with nothing live left was ended by a sign-out, not robbed.
            if ($this->tokenIssuer->revokeChain($token) > 0) {
                $this->logger->warning('Refresh token replayed; chain revoked', [
                    'chain' => $token->getChainId()->toRfc4122(),
                    'user' => $token->getUser()->getId()->toRfc4122(),
                ]);
            }

            return $this->refuse();
        }

        $live = $unanswered ?? $token;

        if (!$live->isUsable()) {
            return $this->refuse();
        }

        return $this->endIfIdle($live) ?? $this->endIfPasswordRefused($live) ?? $this->endIfGrantsEnded($live) ?? (null !== $unanswered && null !== $successor
            ? $this->tokenIssuer->answerAgain($unanswered, $successor)
            : $this->tokenIssuer->rotate($token, $request, $successor));
    }

    /** What a renewal was answered with before, while nothing has used it: a page left mid-load never got that answer (sc-211559). */
    private function unusedSuccessor(#[SensitiveParameter] ?string $successor): ?RefreshToken
    {
        $issued = null === $successor ? null : $this->refreshTokenRepository->findOneByHash(TokenIssuer::hash($successor));

        return null === $issued?->getRevokedAt() ? $issued : null;
    }

    /** A browser signed in by phone code (sc-4235) is signed out with its last live grant, worked out now, so one revoked early ends it at once. */
    private function endIfGrantsEnded(#[SensitiveParameter] RefreshToken $token): ?ApiException
    {
        if (!$token->endsWithGrants() || $this->tokenIssuer->grantsEndFor($token->getUser()) > $this->clock->now()) {
            return null;
        }

        $this->tokenIssuer->revokeChain($token);

        return $this->refuse();
    }

    /** A token is issued at each use, so its age is how long the session has gone unused. */
    private function endIfIdle(#[SensitiveParameter] RefreshToken $token): ?ApiException
    {
        $user = $token->getUser();
        $limit = $this->signInRules->inactivityLimit($user);

        if (null === $limit || $token->getCreatedAt() > $this->clock->now()->sub(new DateInterval(Str\format('P%dD', $limit->days)))) {
            return null;
        }

        $this->tokenIssuer->revokeChain($token);

        return new ApiException(
            ErrorCode::SessionTimedOut,
            'sign_in.idle_timeout',
            [],
            null,
            [],
            [
                'organisation' => $limit->organisation->getName(),
                'days' => $limit->days,
                'email' => $user->getPrimaryEmailAddress()?->getAddress() ?? '',
            ],
            ['{organisation}' => $limit->organisation->getName(), '{days}' => (string) $limit->days],
        );
    }

    /** A session a password opened ends once the rule turns that password away, as the next sign-in would (sc-69). */
    private function endIfPasswordRefused(#[SensitiveParameter] RefreshToken $token): ?ApiException
    {
        $refusal = null === $token->getSignedInWith() && !$token->isBySingleSignOn() ? $this->signInRules->passwordRefusal($token->getUser()) : null;

        if (null === $refusal) {
            return null;
        }

        $this->tokenIssuer->revokeChain($token);

        return $refusal;
    }

    /** @return array{refreshToken?: string, refreshTokenIn?: RefreshTokenDelivery, renewal?: non-empty-string} */
    private static function parse(Request $request): array
    {
        return Input::body($request, Type\shape([
            'refreshToken' => Type\optional(Type\string()),
            'refreshTokenIn' => Type\optional(Type\backed_enum(RefreshTokenDelivery::class)),
            'renewal' => Type\optional(Type\non_empty_string()),
        ]));
    }

    /**
     * @param array{refreshToken?: string, refreshTokenIn?: RefreshTokenDelivery, renewal?: non-empty-string} $body
     */
    private function presented(Request $request, array $body, RefreshTokenDelivery $delivery): ?string
    {
        if (RefreshTokenDelivery::Cookie === $delivery) {
            return RefreshTokenCookies::readFrom($request);
        }

        return $body['refreshToken'] ?? throw ApiException::validation([[
            'propertyPath' => 'refreshToken',
            'message' => $this->translator->trans(ShapeRefusal::FIELD),
            'code' => 'blank',
        ]], $this->translator->trans(ShapeRefusal::REQUEST));
    }

    private function find(#[SensitiveParameter] string $plain): RefreshToken
    {
        return $this->refreshTokenRepository->findOneByHash(TokenIssuer::hash($plain)) ?? throw $this->refuse();
    }

    private function refuse(): ApiException
    {
        return new ApiException(ErrorCode::InvalidRefreshToken, 'sign_in.session_ended');
    }
}
