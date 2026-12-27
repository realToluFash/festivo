<?php

declare(strict_types=1);

namespace App\AI\Exception;

use RuntimeException;
use Throwable;

final class AssistantUnavailable extends RuntimeException
{
    /** @param ?string $retryAfter the provider's Retry-After, as it gave it */
    public function __construct(
        string $message = '',
        int $code = 0,
        ?Throwable $previous = null,
        public readonly ?string $retryAfter = null,
    ) {
        parent::__construct($message, $code, $previous);
    }
}
