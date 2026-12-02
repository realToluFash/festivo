<?php

declare(strict_types=1);

namespace App\Domain\Billing\Tax\Exception;

use RuntimeException;

/** The provider, or VIES behind it, could not check the number within 10 seconds, or said it cannot check now: nothing is saved, since a number is never held unchecked (sc-3940). */
final class TaxIdUnchecked extends RuntimeException
{
}
