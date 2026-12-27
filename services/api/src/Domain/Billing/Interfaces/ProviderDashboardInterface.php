<?php

declare(strict_types=1);

namespace App\Domain\Billing\Interfaces;

/** Where support opens a subscription in the payment provider's own dashboard (sc-3952). */
interface ProviderDashboardInterface
{
    public function subscriptionUrl(string $subscriptionRef): string;
}
