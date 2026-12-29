<?php

declare(strict_types=1);

namespace App\Domain\User\Exception;

use Psl\Str;
use RuntimeException;

/** Meta answered a WhatsApp send with an error status. */
final class WhatsAppRefused extends RuntimeException
{
    public function __construct(
        public readonly int $status,
    ) {
        parent::__construct(Str\format('WhatsApp refused the message with %d.', $status));
    }

    /** A 4xx was never sent; after a 5xx it may have been. */
    public function wasNotSent(): bool
    {
        return 400 <= $this->status && $this->status < 500;
    }
}
