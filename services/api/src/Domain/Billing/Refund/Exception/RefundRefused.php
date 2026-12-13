<?php

declare(strict_types=1);

namespace App\Domain\Billing\Refund\Exception;

use RuntimeException;

/** The provider turned a refund down when asked; its message is the provider's own words, shown to the agent as they are. */
final class RefundRefused extends RuntimeException
{
}
