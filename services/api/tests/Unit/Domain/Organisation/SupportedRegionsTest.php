<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Organisation;

use App\Domain\Organisation\Assistant\SupportedRegions;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\File;
use Psl\Filesystem;
use UnexpectedValueException;

final class SupportedRegionsTest extends TestCase
{
    /** @return iterable<string, array{string, bool}> */
    public static function countries(): iterable
    {
        yield 'the United Kingdom' => ['GB', true];
        yield 'Nigeria' => ['NG', true];
        yield 'Ukraine, served though five of its regions are not' => ['UA', true];
        yield 'the United States' => ['US', true];
        yield 'China' => ['CN', false];
        yield 'Puerto Rico, a territory of the United States' => ['PR', true];
        yield 'Réunion, of France' => ['RE', true];
        yield 'Guernsey, a dependency of the United Kingdom' => ['GG', true];
        yield 'Hong Kong, of China' => ['HK', false];
        yield 'the Cook Islands, in free association with New Zealand' => ['CK', false];
        yield 'Russia' => ['RU', false];
        yield 'Kosovo, a code the list has never seen' => ['XK', false];
        yield 'not a code at all' => ['', false];
    }

    #[Test]
    #[DataProvider('countries')]
    public function theShippedListServesOnlyTheCountriesAnthropicLists(string $countryCode, bool $served): void
    {
        self::assertSame($served, self::shipped()->serves($countryCode));
    }

    #[Test]
    public function aTerritoryIsNotServedOnceItsCountryLeavesTheList(): void
    {
        $regions = new SupportedRegions(self::listing("read_on: '2026-12-13'\ncountries: [GB]\nterritories: {US: [PR], GB: [GG]}"));

        self::assertFalse($regions->serves('PR'));
        self::assertTrue($regions->serves('GG'));
    }

    #[Test]
    #[DataProvider('notCountries')]
    public function aCodeThatIsNotACountryStopsTheListLoading(string $rest): void
    {
        $this->expectException(UnexpectedValueException::class);

        new SupportedRegions(self::listing("read_on: '2026-12-13'\n" . $rest));
    }

    /** @return iterable<string, array{string}> */
    public static function notCountries(): iterable
    {
        yield 'among the countries' => ["countries: [GB, UK]\nterritories: {}"];
        yield 'as a territory' => ["countries: [GB]\nterritories: {GB: [GG, XX]}"];
        yield 'as the country a territory belongs to' => ["countries: [GB]\nterritories: {UK: [GG]}"];
    }

    #[Test]
    #[DataProvider('notDates')]
    public function aReadOnThatIsNotAnIsoDateStopsTheListLoading(string $readOn): void
    {
        $this->expectException(UnexpectedValueException::class);

        new SupportedRegions(self::listing("read_on: '" . $readOn . "'\ncountries: [GB]\nterritories: {}"));
    }

    /** @return iterable<string, array{string}> */
    public static function notDates(): iterable
    {
        yield 'day first' => ['13-12-2026'];
        yield 'a month that does not exist' => ['2026-13-01'];
        yield 'with a time' => ['2026-12-13T10:00:00'];
    }

    private static function shipped(): SupportedRegions
    {
        return new SupportedRegions(\dirname(__DIR__, 4) . '/config/ai/supported-regions.yaml');
    }

    private static function listing(string $rest): string
    {
        $path = Filesystem\create_temporary_file();
        File\write($path, "source: https://www.anthropic.com/legal/supported-regions\n" . $rest . "\n", File\WriteMode::Truncate);

        return $path;
    }
}
