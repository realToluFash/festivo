<?php

declare(strict_types=1);

namespace App\Domain\Billing\RateCard\Exception;

use RuntimeException;

/** A rate card, or a staff action on one, that cannot be accepted; the message says why, for the member of staff. */
final class RateCardRefused extends RuntimeException
{
}
