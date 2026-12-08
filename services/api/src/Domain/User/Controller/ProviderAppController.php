<?php

declare(strict_types=1);

namespace App\Domain\User\Controller;

use App\Domain\User\Http\SignInResponse;
use App\Domain\User\Provider\ProviderAppReturn;
use App\Enum\IdentityProvider;
use App\Enum\RefreshTokenDelivery;
use App\Http\Access\Policy\PublicAccess;
use App\Http\Exception\ApiException;
use App\Http\Input;
use Psl\Type;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;

/** The Android app's runs in Custom Tabs: start an attempt at a provider, then trade Apple's App Link handle for a session. */
#[PublicAccess]
final readonly class ProviderAppController
{
    public function __construct(
        private ProviderAppReturn $providerAppReturn,
        private SignInResponse $signInResponse,
        private RateLimiterFactoryInterface $providerAppAttemptLimiter,
    ) {
    }

    #[Route('/api/auth/oauth/{provider}/attempts', name: 'auth_oauth_provider_attempt', requirements: ['provider' => 'google|apple'], methods: ['POST'])]
    /** The redirect URI the app sends the provider is the API's, so it is the one the code is redeemed with. */
    public function start(Request $request, string $provider): JsonResponse
    {
        $limit = $this->providerAppAttemptLimiter->create($request->getClientIp())->consume();

        if (!$limit->isAccepted()) {
            throw ApiException::tooManyAttempts('limits.sign_in', $limit->getRetryAfter());
        }

        $body = Input::body($request, Type\shape(['state' => Type\string(), 'codeChallenge' => Type\string()]));
        $identityProvider = IdentityProvider::from($provider);
        $this->providerAppReturn->start($identityProvider, $body['state'], $body['codeChallenge']);

        return new JsonResponse(['redirectUri' => $this->providerAppReturn->returnUri($identityProvider)], Response::HTTP_CREATED);
    }

    #[Route('/api/auth/oauth/apple/handle', name: 'auth_oauth_apple_handle', methods: ['POST'])]
    public function exchange(Request $request): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'handle' => Type\string(),
            'codeVerifier' => Type\string(),
            'redirectUri' => Type\optional(Type\string()),
            'nonce' => Type\optional(Type\nullable(Type\string())),
            'refreshTokenIn' => Type\optional(Type\backed_enum(RefreshTokenDelivery::class)),
        ]));

        $result = $this->providerAppReturn->exchange($body['handle'], $body['codeVerifier'], $body['nonce'] ?? null, $body['redirectUri'] ?? null, $request);

        // Two-factor gates this way in as it gates every other: a challenge, not tokens, until the code passes.
        return $this->signInResponse->for($result->admission, $result->user, $body['refreshTokenIn'] ?? RefreshTokenDelivery::Body, $request, ['linked' => $result->linked]);
    }
}
