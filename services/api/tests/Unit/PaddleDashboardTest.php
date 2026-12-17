<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Integrations\Paddle\PaddleDashboard;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

/** sc-3952: support's link opens the subscription in the dashboard of the Paddle the API talks to. */
final class PaddleDashboardTest extends TestCase
{
    #[Test]
    public function theLiveApiOpensTheLiveDashboard(): void
    {
        self::assertSame('https://vendors.paddle.com/subscriptions-v2/sub_01', new PaddleDashboard('https://api.paddle.com/')->subscriptionUrl('sub_01'));
    }

    #[Test]
    public function anyOtherApiOpensTheSandboxDashboard(): void
    {
        self::assertSame('https://sandbox-vendors.paddle.com/subscriptions-v2/sub_01', new PaddleDashboard('https://sandbox-api.paddle.com')->subscriptionUrl('sub_01'));
    }
}
