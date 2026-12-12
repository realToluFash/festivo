<?php

declare(strict_types=1);

namespace App\Domain\User\Exception;

use Psl\Str;
use RuntimeException;

/** The SMS provider answered and did not take the text. */
final class TextMessageRefused extends RuntimeException
{
    public function __construct(
        public readonly int $status,
        public readonly ?string $providerCode,
    ) {
        parent::__construct(
            null === $providerCode
                ? Str\format('The SMS provider refused the message with %d.', $status)
                : Str\format('The SMS provider refused the message with %d (%s).', $status, $providerCode),
        );
    }

    /** A 4xx faults the request itself, so sending it again would fail the same way (RFC 9110 §15.5); 429 only asks to wait. */
    public function isFinal(): bool
    {
        return 400 <= $this->status && $this->status < 500 && 429 !== $this->status;
    }
}
