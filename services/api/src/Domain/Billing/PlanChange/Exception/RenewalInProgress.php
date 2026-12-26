<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange\Exception;

use RuntimeException;

final class RenewalInProgress extends RuntimeException
{
}
