<?php

declare(strict_types=1);

namespace App\Tests\Unit\Sc185301;

use PHPUnit\Framework\TestCase;

final class DeliberateFailureTest extends TestCase
{
    public function testItFailsOnPurpose(): void
    {
        static::assertSame(4, 3, 'sc-185301 deliberate failure');
    }
}
