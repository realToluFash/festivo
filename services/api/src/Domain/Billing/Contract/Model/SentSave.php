<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Model;

/** A contract save's Idempotency-Key (draft-ietf-httpapi-idempotency-key-header), one per set of values on the form, and the request it came with, hashed. */
final readonly class SentSave
{
    public function __construct(
        public string $key,
        public string $fingerprint,
    ) {
    }
}
