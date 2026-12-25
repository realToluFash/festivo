<?php

declare(strict_types=1);

namespace App\Integrations\OpenIdConnect;

use App\Domain\User\Exception\AppleGrantNotRevoked;
use App\Domain\User\Interfaces\AppleGrantsInterface;
use App\Domain\User\Model\AppleGrant;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use Psl\Str;
use Psl\Type;
use SensitiveParameter;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

final readonly class HttpAppleGrants implements AppleGrantsInterface
{
    private const int TIMEOUT_SECONDS = 10;

    public function __construct(
        private HttpClientInterface $httpClient,
        #[SensitiveParameter]
        private AppleClientSecret $appleClientSecret,
        #[Autowire(env: 'OAUTH_APPLE_TOKEN_URI')]
        private string $redemptionEndpoint,
        #[Autowire(env: 'OAUTH_APPLE_REVOKE_URI')]
        private string $revocationEndpoint,
        #[Autowire(env: 'OAUTH_APPLE_WEB_CLIENT_ID')]
        private string $webClientId,
        #[Autowire(env: 'OAUTH_APPLE_APP_CLIENT_ID')]
        private string $appClientId,
    ) {
    }

    public function redeem(
        #[SensitiveParameter]
        string $code,
        #[SensitiveParameter]
        ?string $codeVerifier = null,
        ?string $redirectUri = null,
    ): AppleGrant {
        $clientId = null === $redirectUri ? $this->appClientId : $this->webClientId;
        $secret = '' === $clientId ? null : $this->appleClientSecret->issue($clientId);

        if (null === $secret) {
            throw self::notRedeemed();
        }

        try {
            $response = $this->httpClient->request('POST', $this->redemptionEndpoint, [
                'timeout' => self::TIMEOUT_SECONDS,
                'body' => [
                    'grant_type' => 'authorization_code',
                    'code' => $code,
                    'client_id' => $clientId,
                    'client_secret' => $secret,
                    ...(null === $codeVerifier ? [] : ['code_verifier' => $codeVerifier]),
                    ...(null === $redirectUri ? [] : ['redirect_uri' => $redirectUri]),
                ],
            ]);
            $body = Type\shape(['id_token' => Type\non_empty_string(), 'refresh_token' => Type\non_empty_string()], true)->coerce($response->toArray());
        } catch (ExceptionInterface|Type\Exception\CoercionException) {
            throw self::notRedeemed();
        }

        return new AppleGrant($body['id_token'], $body['refresh_token'], $clientId);
    }

    public function revoke(#[SensitiveParameter] string $refreshToken, string $clientId): void
    {
        $secret = $this->appleClientSecret->issue($clientId) ?? throw new AppleGrantNotRevoked('Soirely has no key to sign for Apple with.');

        try {
            $status = $this->httpClient->request('POST', $this->revocationEndpoint, [
                'timeout' => self::TIMEOUT_SECONDS,
                'body' => ['client_id' => $clientId, 'client_secret' => $secret, 'token' => $refreshToken, 'token_type_hint' => 'refresh_token'],
            ])->getStatusCode();
        } catch (ExceptionInterface) {
            throw new AppleGrantNotRevoked('Apple could not be reached.');
        }

        if (200 !== $status) {
            throw new AppleGrantNotRevoked(Str\format('Apple answered %d.', $status));
        }
    }

    private static function notRedeemed(): ApiException
    {
        return new ApiException(ErrorCode::OAuthTokenInvalid, 'provider.code_not_redeemed');
    }
}
