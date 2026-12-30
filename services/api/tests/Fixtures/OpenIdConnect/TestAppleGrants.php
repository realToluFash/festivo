<?php

declare(strict_types=1);

namespace App\Tests\Fixtures\OpenIdConnect;

use App\Domain\User\Exception\AppleGrantNotRevoked;
use App\Domain\User\Interfaces\AppleGrantsInterface;
use App\Domain\User\Model\AppleGrant;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use SensitiveParameter;

/** Apple's token and revocation endpoints the suite controls. */
final class TestAppleGrants implements AppleGrantsInterface
{
    /** @var array<string, AppleGrant> */
    private array $codes = [];

    /** @var list<array{string, string}> */
    public array $revoked = [];

    public bool $answers = true;

    public function issue(string $code, #[SensitiveParameter] string $idToken, string $clientId = 'soirely-web.test'): void
    {
        $this->codes[$code] = new AppleGrant($idToken, 'refresh-' . $code, $clientId);
    }

    public function redeem(
        #[SensitiveParameter]
        string $code,
        #[SensitiveParameter]
        ?string $codeVerifier = null,
        ?string $redirectUri = null,
    ): AppleGrant {
        $grant = $this->codes[$code] ?? throw new ApiException(ErrorCode::OAuthTokenInvalid, 'provider.code_not_redeemed');
        unset($this->codes[$code]);

        return $grant;
    }

    public function revoke(#[SensitiveParameter] string $refreshToken, string $clientId): void
    {
        if (!$this->answers) {
            throw new AppleGrantNotRevoked('Apple answered 503.');
        }

        $this->revoked[] = [$refreshToken, $clientId];
    }
}
