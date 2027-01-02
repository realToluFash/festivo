<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Billing;

use App\Domain\Billing\Contract\ContractPrice;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

final class ContractPriceTest extends TestCase
{
    /** @return iterable<string, array{int, ?int, int}> */
    public static function prices(): iterable
    {
        yield 'no discount' => [249_000, null, 249_000];
        yield 'an exact discount' => [249_000, 1_000, 224_100];
        yield 'a half rounds up' => [100_001, 5_000, 50_001];
        yield 'over a half rounds up' => [100_001, 3_333, 66_671];
        yield 'under a half rounds down' => [100_001, 7_500, 25_000];
        yield 'another half rounds up' => [100_003, 5_000, 50_002];
    }

    #[Test]
    #[DataProvider('prices')]
    public function theDiscountComesOffToTheMinorUnitWithAHalfRoundedUp(int $price, ?int $discountBasisPoints, int $charged): void
    {
        self::assertSame($charged, ContractPrice::charged($price, $discountBasisPoints));
    }
}
