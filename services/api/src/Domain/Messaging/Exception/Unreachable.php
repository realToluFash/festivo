<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Exception;

use RuntimeException;
use Throwable;

/** Nothing to send to on this channel: no address, say. Recorded Failed at once, since a retry would find the same. */
final class Unreachable extends RuntimeException
{
    /**
     * @param ?string $providerCode the provider's own code for why, shown beside the failure (sc-3946)
     */
    public function __construct(
        string $message,
        ?Throwable $previous = null,
        public readonly ?string $providerCode = null,
    ) {
        parent::__construct($message, 0, $previous);
    }
}
