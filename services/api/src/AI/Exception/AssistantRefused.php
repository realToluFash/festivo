<?php

declare(strict_types=1);

namespace App\AI\Exception;

use RuntimeException;
use Throwable;

final class AssistantRefused extends RuntimeException
{
    /** The tokens are what the provider counted for a turn it answered without anything usable; the interaction keeps them (sc-3989). */
    public function __construct(
        string $message = '',
        int $code = 0,
        ?Throwable $previous = null,
        public readonly int $inputTokens = 0,
        public readonly int $outputTokens = 0,
    ) {
        parent::__construct($message, $code, $previous);
    }
}
