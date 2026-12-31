<?php

declare(strict_types=1);

namespace App\AI\Exception;

use App\AI\Model\Tokens;
use RuntimeException;
use Throwable;

final class TurnStopped extends RuntimeException
{
    /** The tokens are what the provider had counted when the call was cancelled; the interaction keeps them (sc-3988). */
    public function __construct(
        string $message = 'The asker stopped the turn.',
        int $code = 0,
        ?Throwable $previous = null,
        public readonly Tokens $tokens = new Tokens(),
    ) {
        parent::__construct($message, $code, $previous);
    }

    /** Not chained to this one: thrown inside the provider's stream generator, it crashes PHP when kept as the previous exception. */
    public function withTokens(Tokens $tokens): self
    {
        return new self($this->getMessage(), 0, null, $tokens);
    }
}
