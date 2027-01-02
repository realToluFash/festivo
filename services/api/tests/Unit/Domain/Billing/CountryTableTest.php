<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Billing;

use App\Domain\Billing\Tax\CountryTable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\File;
use Psl\Filesystem;
use Psl\Str;
use UnexpectedValueException;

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
        yield 'Venezuela, on Paddle\'s list' => ['VE', false];
        yield 'Iraq, on Paddle\'s list' => ['IQ', false];
        yield 'Sint Maarten, once the Netherlands Antilles' => ['SX', false];
        yield 'Nigeria, a row' => ['NG', true];
        yield 'Ukraine, sold though Paddle blocks five of its regions' => ['UA', true];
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

    /** @return iterable<string, array{string, string, bool}> */
    public static function billingTerms(): iterable
    {
        yield 'Czechia' => ['CZ', 'EUR', true];
        yield 'Denmark' => ['DK', 'EUR', true];
        yield 'Hungary' => ['HU', 'EUR', true];
        yield 'Poland' => ['PL', 'EUR', true];
        yield 'Romania' => ['RO', 'EUR', true];
        yield 'Sweden' => ['SE', 'EUR', true];
        yield 'Norway' => ['NO', 'EUR', true];
        yield 'Iceland' => ['IS', 'EUR', true];
        yield 'Liechtenstein' => ['LI', 'EUR', true];
        yield 'Germany' => ['DE', 'EUR', true];
        yield 'the United Kingdom' => ['GB', 'GBP', true];
        yield 'the United States' => ['US', 'USD', false];
        yield 'Brazil, no row' => ['BR', 'USD', false];
        yield 'North Korea, where plans are not sold' => ['KP', 'USD', false];
    }

    #[Test]
    #[DataProvider('billingTerms')]
    public function theShippedTableSetsCurrencyAndTaxIdEligibility(string $countryCode, string $currency, bool $taxIdOffered): void
    {
        $table = new CountryTable(\dirname(__DIR__, 4) . '/config/billing/countries.yaml');
        $terms = $table->of($countryCode);

        self::assertSame($currency, $terms->currency);
        self::assertSame($taxIdOffered, $terms->taxIdOffered);
    }

    /** @return iterable<string, array{string, string}> */
    public static function forbiddenTierCountries(): iterable
    {
        yield 'not sold' => ['RU', 'USD'];
        yield 'non-USD outside the EEA' => ['GB', 'GBP'];

        foreach (['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IS',
            'IT', 'LI', 'LT', 'LU', 'LV', 'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK'] as $country) {
            yield $country => [$country, 'USD'];
        }
    }

    #[Test]
    #[DataProvider('forbiddenTierCountries')]
    public function rejectsForbiddenTierCountries(string $country, string $currency): void
    {
        $fixture = Filesystem\create_temporary_file();
        $sold = 'RU' === $country ? 'false' : 'true';

        try {
            File\write($fixture, Str\format(<<<'YAML'
                default: {currency: USD, tax_name: vat, with_tax: true, tax_id: false, sold: true}
                countries:
                    %s: {currency: %s, tax_name: vat, with_tax: true, tax_id: false, sold: %s}
                tiers: {B: [%s], C: []}
                YAML, $country, $currency, $sold, $country));
            $this->expectException(UnexpectedValueException::class);
            $this->expectExceptionMessage('cannot place ' . $country . ' in tier B');
            new CountryTable($fixture);
        } finally {
            Filesystem\delete_file($fixture);
        }
    }
}
