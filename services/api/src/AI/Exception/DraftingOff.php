<?php

declare(strict_types=1);

namespace App\AI\Exception;

use DateTimeImmutable;
use RuntimeException;
use Throwable;

/** No included draft is left and the credits do not cover one (sc-3989). */
final class DraftingOff extends RuntimeException
{
    /** @param DateTimeImmutable $backOn the first day of the next period, in the organisation's time zone */
    public function __construct(
        public readonly DateTimeImmutable $backOn,
        ?Throwable $previous = null,
    ) {
        parent::__construct('Drafting is off until ' . $backOn->format('Y-m-d') . '.', 0, $previous);
    }
}
