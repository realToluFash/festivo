<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Tests\FunctionalTestCase;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Regex;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

final class AssistantLookedAtLabelsTest extends FunctionalTestCase
{
    #[Test]
    #[DataProvider('countedLabels')]
    public function keepsEachFormattedCountWithTheNextWord(string $key, string $locale, int $count, string $formattedCount): void
    {
        $parameters = ['count' => $count];
        $expected = ["{$formattedCount}\u{00A0}"];
        if ('without_seat_some' === $key) {
            $parameters['sent'] = 1;
            $expected = ["1\u{00A0}", ...$expected];
        }

        $label = self::service(TranslatorInterface::class)->trans('assistant.looked_at.' . $key, $parameters, null, $locale);
        $numbers = Vec\map(
            Regex\every_match($label, '/[0-9]+(?:[.,\p{Zs}][0-9]+)*\p{Zs}?/u') ?? [],
            static fn (array $match): string => $match[0],
        );

        self::assertSame($expected, $numbers, 'Each number must use locale grouping and be followed by U+00A0.');
    }

    /** @return iterable<string, array{string, string, int, string}> */
    public static function countedLabels(): iterable
    {
        $keys = ['budget_history', 'guests', 'guests_counted', 'schedule', 'seating_plan', 'timeline', 'without_seat', 'without_seat_some'];
        $millions = [
            'en' => '1,000,000',
            'es' => '1.000.000',
            'fr' => "1\u{202F}000\u{202F}000",
            'pt' => "1\u{00A0}000\u{00A0}000",
        ];

        foreach ($keys as $key) {
            foreach ($millions as $locale => $million) {
                foreach ([1 => '1', 2 => '2', 1_000_000 => $million] as $count => $formattedCount) {
                    yield "{$key} {$locale} {$count}" => [$key, $locale, $count, $formattedCount];
                }
            }
        }
    }
}
