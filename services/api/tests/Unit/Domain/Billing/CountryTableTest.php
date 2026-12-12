<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Billing;

use App\Domain\Billing\Tax\CountryTable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

final class CountryTableTest extends TestCase
{
    /** @return iterable<string, array{string, bool}> */
    public static function countries(): iterable
    {
        yield 'Russia' => ['RU', false];
        yield 'Iran' => ['IR', false];
        yield 'North Korea' => ['KP', false];
        yield 'Cuba' => ['CU', false];
        yield 'Syria' => ['SY', false];
        yield 'Belarus' => ['BY', false];
        yield 'Nigeria, a row' => ['NG', false];
        yield 'the United Kingdom, a row' => ['GB', true];
        yield 'Brazil, no row' => ['BR', true];
    }

    #[Test]
    #[DataProvider('countries')]
    public function theShippedTableMarksWhereThePlansAreNotSold(string $countryCode, bool $sold): void
    {
        $table = new CountryTable(\dirname(__DIR__, 4) . '/config/billing/countries.yaml');

        self::assertSame($sold, $table->of($countryCode)->sold);
    }
}
