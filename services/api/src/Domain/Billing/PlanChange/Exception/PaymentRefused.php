<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange\Exception;

use RuntimeException;

/** The provider refused to charge the saved payment method, declined or needing its payer to authenticate it, and nothing changed (sc-3935). */
final class PaymentRefused extends RuntimeException
{
}
