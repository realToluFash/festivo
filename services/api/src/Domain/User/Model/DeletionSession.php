<?php

declare(strict_types=1);

namespace App\Domain\User\Model;

use DateTimeImmutable;
use SensitiveParameter;

/** What the public page works with: a token that opens the deletion and nothing else, and the proof it was given for. */
final readonly class DeletionSession
{
    public function __construct(
        #[SensitiveParameter]
        public string $accessToken,
        public DateTimeImmutable $expiresAt,
        #[SensitiveParameter]
        public string $proof,
        public DateTimeImmutable $proofExpiresAt,
    ) {
    }
}
