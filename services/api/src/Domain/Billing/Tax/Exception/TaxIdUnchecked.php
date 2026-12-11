<?php

declare(strict_types=1);

namespace App\Domain\Billing\Tax\Exception;

use RuntimeException;

/** The provider, or VIES behind it, could not check the number in the seconds a tax ID is given, or said it cannot check now: nothing is saved, since a number is never held unchecked (sc-3940). A remove out of time throws it too. */
final class TaxIdUnchecked extends RuntimeException
{
}
