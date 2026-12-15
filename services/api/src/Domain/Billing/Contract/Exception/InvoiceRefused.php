<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Exception;

use RuntimeException;

/** The provider would not issue the invoice; its message is the provider's reason, shown to staff as given. */
final class InvoiceRefused extends RuntimeException
{
}
