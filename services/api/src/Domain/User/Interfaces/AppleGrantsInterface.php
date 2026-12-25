<?php

declare(strict_types=1);

namespace App\Domain\User\Interfaces;

use App\Domain\User\Exception\AppleGrantNotRevoked;
use App\Domain\User\Model\AppleGrant;
use App\Http\Exception\ApiException;
use SensitiveParameter;

/** Apple's authorisation of Soirely itself, taken so it can be revoked when the account goes (Sign in with Apple REST API). */
interface AppleGrantsInterface
{
    /**
     * `$codeVerifier` and `$redirectUri` are the browser's; the native sheet's code has neither and belongs to the app's own client.
     *
     * @throws ApiException oauth_token_invalid, when Apple refuses the code or gives nothing to revoke
     */
    public function redeem(
        #[SensitiveParameter]
        string $code,
        #[SensitiveParameter]
        ?string $codeVerifier = null,
        ?string $redirectUri = null,
    ): AppleGrant;

    /** @throws AppleGrantNotRevoked when Apple did not say it was revoked, for whatever reason */
    public function revoke(#[SensitiveParameter] string $refreshToken, string $clientId): void;
}
