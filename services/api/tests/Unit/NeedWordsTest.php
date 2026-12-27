<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Enum\NeedKind;
use App\Locale\NeedWords;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\File;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Translation\Loader\ArrayLoader;
use Symfony\Component\Translation\Translator;

final class NeedWordsTest extends TestCase
{
    /** @return iterable<string, array{string}> */
    public static function locales(): iterable
    {
        foreach (['en', 'es', 'fr', 'pt'] as $locale) {
            yield $locale => [$locale];
        }
    }

    #[Test]
    #[DataProvider('locales')]
    public function everyNeedCodeHasWordsInTheLocale(string $locale): void
    {
        $catalogue = Json\typed(File\read(\dirname(__DIR__, 2) . '/translations/messages+intl-icu.' . $locale . '.json'), Type\dict(Type\string(), Type\string()));
        $keys = Vec\flat_map(NeedKind::cases(), static fn (NeedKind $kind): array => Vec\map($kind->codes(), static fn (string $code): string => NeedWords::key($kind, $code)));

        foreach ($keys as $key) {
            self::assertNotSame('', $catalogue[$key] ?? '', "{$key} has no words in {$locale}");
        }
    }

    #[Test]
    public function aCodeWithNoWordsInTheLanguageFallsBackToItsEnglishWordsNeverToTheCode(): void
    {
        $translator = new Translator('en');
        $translator->addLoader('array', new ArrayLoader());
        $translator->addResource('array', ['guest_export.allergen.tree_nuts' => 'Tree nuts'], 'en', 'messages');
        $translator->addResource('array', ['guest_export.allergen.milk' => 'Lait'], 'fr', 'messages');

        $words = new NeedWords($translator);

        self::assertSame('Tree nuts', $words->of(NeedKind::Allergen, 'tree_nuts', 'fr'));
        self::assertSame('Lait', $words->of(NeedKind::Allergen, 'milk', 'fr'));
    }

    #[Test]
    public function eachCountedCodeIsWordedInItsGroupAnOtherAmongThem(): void
    {
        $translator = new Translator('en');
        $translator->addLoader('array', new ArrayLoader());
        $translator->addResource('array', ['guest_export.allergen.other' => 'Other allergy', 'guest_export.diet.other' => 'Other', 'guest_export.access.step_free' => 'Step-free access'], 'en', 'messages');

        $words = new NeedWords($translator)->forCounts(['people' => 3, 'allergies' => (object) ['other' => 1], 'diet' => ['other' => 2], 'access' => ['step_free' => 1]], 'en');

        self::assertEquals(['allergies' => (object) ['other' => 'Other allergy'], 'diet' => (object) ['other' => 'Other'], 'access' => (object) ['step_free' => 'Step-free access']], $words);
    }
}
