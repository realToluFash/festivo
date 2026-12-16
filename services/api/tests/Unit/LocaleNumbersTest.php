<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Locale\LocaleNumbers;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Translation\Translator;

/** The API writes a number as the clients' Intl does, so a refusal and the screen beside it agree (sc-3917). */
final class LocaleNumbersTest extends TestCase
{
    /** @return iterable<string, array{string, int|float, non-negative-int, string}> */
    public static function written(): iterable
    {
        yield 'en groups four digits' => ['en', 2000, 0, '2,000'];
        yield 'fr groups four digits' => ['fr', 2000, 0, "2\u{202F}000"];
        yield 'es leaves four digits ungrouped' => ['es', 2000, 0, '2000'];
        yield 'es groups five' => ['es', 20000, 0, '20.000'];
        yield 'pt is Portugal’s, four digits ungrouped' => ['pt', 2000, 0, '2000'];
        yield 'pt groups five with a space' => ['pt', 20000, 0, "20\u{A0}000"];
        yield 'en with two decimals' => ['en', 12.5, 2, '12.50'];
        yield 'fr with two decimals' => ['fr', 12.5, 2, '12,50'];
        yield 'es with three decimals' => ['es', 1234.5, 3, '1234,500'];
    }

    /** @param non-negative-int $digits */
    #[Test]
    #[DataProvider('written')]
    public function aNumberIsWrittenAsTheClientsWriteIt(string $locale, int|float $number, int $digits, string $expected): void
    {
        self::assertSame($expected, new LocaleNumbers(new Translator($locale))->decimal($number, $digits));
    }

    #[Test]
    public function aLocaleNamedOverridesTheReadersLocale(): void
    {
        self::assertSame("2\u{202F}000", new LocaleNumbers(new Translator('en'))->decimal(2000, locale: 'fr'));
    }

    /** @return iterable<string, array{string, string, ?int}> */
    public static function typed(): iterable
    {
        foreach (['en', 'es', 'pt', 'fr', 'de'] as $locale) {
            yield $locale . ' plain' => [$locale, '4000', 4000];
            yield $locale . ' space' => [$locale, '4 000', 4000];
            yield $locale . ' no-break space' => [$locale, "4\u{A0}000", 4000];
            yield $locale . ' narrow no-break space' => [$locale, "4\u{202F}000", 4000];
            yield $locale . ' a leading zero' => [$locale, '0400', 400];
            yield $locale . ' padded' => [$locale, " 4000\u{A0}", 4000];
            yield $locale . ' two kinds of space' => [$locale, "4 000\u{A0}000", null];
            yield $locale . ' a sign' => [$locale, '-4000', null];
            yield $locale . ' a letter' => [$locale, '4000a', null];
            yield $locale . ' a suffix' => [$locale, '4k', null];
        }

        foreach (['en', 'de'] as $locale) {
            yield $locale . ' comma' => [$locale, '4,000', 4000];
            yield $locale . ' a leading zero grouped' => [$locale, '0,400', 400];
            yield $locale . ' millions' => [$locale, '1,234,567', 1_234_567];
            yield $locale . ' decimal' => [$locale, '4.5', null];
            yield $locale . ' the other separator' => [$locale, '4.000', null];
            yield $locale . ' two groups short' => [$locale, '40,00', null];
            yield $locale . ' a group too long' => [$locale, '4,0000', null];
            yield $locale . ' nothing before' => [$locale, ',400', null];
            yield $locale . ' doubled' => [$locale, '4,,000', null];
            yield $locale . ' a comma and a space' => [$locale, '4,000 000', null];
        }

        foreach (['es', 'pt'] as $locale) {
            yield $locale . ' point' => [$locale, '4.000', 4000];
            yield $locale . ' decimal' => [$locale, '4,5', null];
            yield $locale . ' the other separator' => [$locale, '4,000', null];
            yield $locale . ' two groups short' => [$locale, '40.00', null];
        }

        yield 'fr decimal' => ['fr', '4,5', null];
        yield 'fr comma' => ['fr', '4,000', null];
        yield 'fr point' => ['fr', '4.000', null];
        yield 'fr millions' => ['fr', "1\u{202F}234\u{202F}567", 1_234_567];
    }

    #[Test]
    #[DataProvider('typed')]
    public function aWholeNumberIsReadAsTheConsoleWritesIt(string $locale, string $typed, ?int $expected): void
    {
        self::assertSame($expected, LocaleNumbers::whole($typed, $locale));
    }
}
