<?php

declare(strict_types=1);

namespace App\Domain\Billing\Tax\Exception;

use RuntimeException;

/** The provider checked the number and does not recognise it for the country: nothing is saved (sc-3940). */
final class TaxIdRejected extends RuntimeException
{
}
