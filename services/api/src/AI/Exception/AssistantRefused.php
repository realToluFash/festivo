<?php

declare(strict_types=1);

namespace App\AI\Exception;

use App\AI\Model\Tokens;
use RuntimeException;
use Throwable;

final class AssistantRefused extends RuntimeException
{
    /** The tokens are what the provider counted for a turn it answered without anything usable; the interaction keeps them (sc-3989). */
    public function __construct(
        string $message = '',
        int $code = 0,
        ?Throwable $previous = null,
        public readonly Tokens $tokens = new Tokens(),
    ) {
        parent::__construct($message, $code, $previous);
    }
}
