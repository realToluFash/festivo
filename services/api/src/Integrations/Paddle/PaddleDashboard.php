<?php

declare(strict_types=1);

namespace App\Integrations\Paddle;

use App\Domain\Billing\Interfaces\ProviderDashboardInterface;
use Psl\Str;

/** Where support opens a subscription in Paddle's dashboard (sc-3952): the live dashboard for the live API, the sandbox's for anything else. */
final readonly class PaddleDashboard implements ProviderDashboardInterface
{
    private const string LIVE_API = 'https://api.paddle.com';

    public function __construct(
        private string $apiBase,
    ) {
    }

    public function subscriptionUrl(string $subscriptionRef): string
    {
        $host = self::LIVE_API === Str\trim_right($this->apiBase, '/') ? 'https://vendors.paddle.com' : 'https://sandbox-vendors.paddle.com';

        return $host . '/subscriptions-v2/' . \rawurlencode($subscriptionRef);
    }
}
