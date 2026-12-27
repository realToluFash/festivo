<?php

declare(strict_types=1);

namespace App\Integrations\OpenIdConnect;

use App\Domain\User\Interfaces\CodeRedeemerInterface;
use App\Enum\ErrorCode;
use App\Enum\IdentityProvider;
use App\Http\Exception\ApiException;
use Psl\Type;
use SensitiveParameter;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/** The web client's code, redeemed at the provider's token endpoint with the secret only the API holds. */
final readonly class HttpCodeRedeemer implements CodeRedeemerInterface
{
    public function __construct(
        private HttpClientInterface $httpClient,
        private string $googleRedemptionEndpoint,
        private string $googleWebClientId,
        #[SensitiveParameter]
        private string $googleWebClientSecret,
        private string $googleAppRedemptionEndpoint,
        private string $googleAppClientId,
        private string $appleRedemptionEndpoint,
        private string $appleWebClientId,
        #[SensitiveParameter]
        private AppleClientSecret $appleClientSecret,
    ) {
    }

    public function redeem(
        IdentityProvider $provider,
        #[SensitiveParameter]
        string $code,
        #[SensitiveParameter]
        string $codeVerifier,
        string $redirectUri,
    ): string {
        return match ($provider) {
            IdentityProvider::Google => $this->redeemAt($this->googleRedemptionEndpoint, $this->googleWebClientId, $this->googleWebClientSecret, $code, $codeVerifier, $redirectUri),
            IdentityProvider::Apple => $this->redeemAt($this->appleRedemptionEndpoint, $this->appleWebClientId, $this->appleClientSecret->issue(), $code, $codeVerifier, $redirectUri),
        };
    }

    /** Development and QA ask the real Google from Android and the sandbox from the web, so the two clients may differ there; where no app client is set, it is the web client. */
    public function redeemAppReturn(
        IdentityProvider $provider,
        #[SensitiveParameter]
        string $code,
        #[SensitiveParameter]
        string $codeVerifier,
        string $redirectUri,
    ): string {
        return match ($provider) {
            IdentityProvider::Google => $this->redeemAt($this->googleAppRedemptionEndpoint, '' === $this->googleAppClientId ? $this->googleWebClientId : $this->googleAppClientId, $this->googleWebClientSecret, $code, $codeVerifier, $redirectUri),
            IdentityProvider::Apple => $this->redeem($provider, $code, $codeVerifier, $redirectUri),
        };
    }

    private function redeemAt(
        string $endpoint,
        string $clientId,
        #[SensitiveParameter]
        ?string $secret,
        #[SensitiveParameter]
        string $code,
        #[SensitiveParameter]
        string $codeVerifier,
        string $redirectUri,
    ): string {
        if (null === $secret || '' === $clientId) {
            throw new ApiException(ErrorCode::OAuthTokenInvalid, 'provider.code_not_redeemed');
        }

        try {
            $response = $this->httpClient->request('POST', $endpoint, [
                'body' => [
                    'grant_type' => 'authorization_code',
                    'code' => $code,
                    'code_verifier' => $codeVerifier,
                    'redirect_uri' => $redirectUri,
                    'client_id' => $clientId,
                    'client_secret' => $secret,
                ],
            ]);

            $body = Type\shape(['id_token' => Type\non_empty_string()], true)->coerce($response->toArray());
        } catch (ExceptionInterface|Type\Exception\CoercionException) {
            throw new ApiException(ErrorCode::OAuthTokenInvalid, 'provider.code_not_redeemed');
        }

        return $body['id_token'];
    }
}
