<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Billing\RateCard\Exception\RateCardRefused;
use App\Domain\Billing\RateCard\RateCardParser;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Psl\Dict;

final class RateCardParserTest extends TestCase
{
    private const array OTHER = ['name' => 'Other', 'utility' => 0.01, 'marketing' => 0.06];

    private const array GERMANY = ['name' => 'Germany', 'utility' => 0.07, 'marketing' => 0.1365, 'countries' => ['DE']];

    #[Test]
    public function aCardReadsAsItsMarketsInMicroDollars(): void
    {
        self::assertSame(
            [
                ['name' => 'Germany', 'utility' => 70_000, 'marketing' => 136_500, 'countries' => ['DE']],
                ['name' => 'Other', 'utility' => 10_000, 'marketing' => 60_000, 'countries' => []],
            ],
            RateCardParser::markets(['markets' => [self::GERMANY, self::OTHER]]),
        );
    }

    #[Test]
    public function aPastedAuthenticationPriceIsIgnored(): void
    {
        self::assertSame(
            RateCardParser::markets(['markets' => [self::GERMANY, self::OTHER]]),
            RateCardParser::markets(['markets' => [['authentication' => 0.07] + self::GERMANY, ['authentication' => null] + self::OTHER]]),
        );
    }

    #[Test]
    #[TestWith([0.0063, 6_300])]
    #[TestWith([0.0113, 11_300])]
    #[TestWith([1, 1_000_000])]
    #[TestWith([0.01130001, 11_301])]
    #[TestWith([0.0000000001, 1])]
    public function aPriceIsNeverReadAsLessThanMetasNorAsMoreForItsBinaryFraction(float|int $dollars, int $microDollars): void
    {
        self::assertSame($microDollars, RateCardParser::markets(['markets' => [['utility' => $dollars] + self::OTHER]])[0]['utility']);
    }

    /** @return iterable<string, array{mixed, string}> */
    public static function refusals(): iterable
    {
        $with = static fn (array $germany): array => ['markets' => [$germany + self::GERMANY, self::OTHER]];
        $without = static fn (string $category): array => ['markets' => [Dict\diff_by_key(self::GERMANY, [$category => true]), self::OTHER]];

        yield 'no markets' => [['countries' => []], 'The file has no list of markets.'];
        yield 'no utility price' => [$without('utility'), 'Germany has no utility price.'];
        yield 'no marketing price' => [$without('marketing'), 'Germany has no marketing price.'];
        yield 'a price of zero' => [$with(['utility' => 0]), 'Germany has the utility price 0, which is not a number above zero.'];
        yield 'a price below zero' => [$with(['marketing' => -0.01]), 'Germany has the marketing price -0.01, which is not a number above zero.'];
        yield 'a price in words' => [$with(['utility' => '0.07']), "Germany has the utility price '0.07', which is not a number above zero."];
        yield 'a price past any number' => [$with(['utility' => \INF]), 'Germany has the utility price INF, which is not a number above zero.'];
        yield 'a country in two markets' => [['markets' => [self::GERMANY, ['name' => 'Austria', 'countries' => ['AT', 'DE']] + self::GERMANY, self::OTHER]], 'DE is in two markets, Germany and Austria.'];
        yield 'a country twice in one market' => [$with(['countries' => ['DE', 'DE']]), 'Germany names DE twice.'];
        yield 'an alpha-3 code' => [$with(['countries' => ['DEU']]), 'Germany names "DEU", which is not an ISO 3166-1 alpha-2 country code.'];
        yield 'a code no country has' => [$with(['countries' => ['XK']]), 'Germany names "XK", which is not an ISO 3166-1 alpha-2 country code.'];
        yield 'no countries' => [$with(['countries' => []]), 'Germany has no list of countries.'];
        yield 'no Other market' => [['markets' => [self::GERMANY]], 'There is no Other market, which prices every country no market names.'];
        yield 'Other with countries' => [['markets' => [self::OTHER + ['countries' => ['IS']]]], 'Other names countries: it is every country no other market names, so it has no country list.'];
        yield 'a market listed twice' => [['markets' => [self::OTHER, self::OTHER]], 'Other is listed twice.'];
        yield 'a market with no name' => [['markets' => [self::OTHER, ['utility' => 0.01]]], 'Market 2 has no name.'];
    }

    #[Test]
    #[DataProvider('refusals')]
    public function aCardThatCannotPriceEveryCountryIsRefusedNamingTheFirstProblem(mixed $card, string $why): void
    {
        $this->expectExceptionObject(new RateCardRefused($why));

        RateCardParser::markets($card);
    }
}
