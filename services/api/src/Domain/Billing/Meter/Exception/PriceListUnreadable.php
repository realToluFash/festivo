<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter\Exception;

use RuntimeException;

/** The provider's price list answered an error, something that is no price list, or nothing. */
final class PriceListUnreadable extends RuntimeException
{
}
