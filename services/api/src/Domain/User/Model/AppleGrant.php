<?php

declare(strict_types=1);

namespace App\Domain\User\Model;

use SensitiveParameter;

final readonly class AppleGrant
{
    public function __construct(
        #[SensitiveParameter]
        public string $idToken,
        #[SensitiveParameter]
        public string $refreshToken,
        public string $clientId,
    ) {
    }
}
