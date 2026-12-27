<?php

declare(strict_types=1);

namespace App\Locale;

use App\Enum\NeedKind;
use Psl\Dict;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The words for a need code that the guest export, the kitchen sheet and the assistant all use. A locale with none for a code falls back to English, never to the code (sc-161862). */
final readonly class NeedWords
{
    public function __construct(
        private TranslatorInterface $translator,
    ) {
    }

    public static function key(NeedKind $kind, string $code): string
    {
        return 'guest_export.' . $kind->value . '.' . $code;
    }

    public function of(NeedKind $kind, string $code, ?string $locale = null): string
    {
        $key = self::key($kind, $code);
        $words = $this->translator->trans($key, [], 'messages', $locale);

        return $key === $words ? $this->translator->trans($key, [], 'messages', 'en') : $words;
    }

    /**
     * The words for each code counted, by group as the counts hold them.
     *
     * @param array<string, mixed> $counts guests in numbers' counts, each group's codes by count
     *
     * @return array<string, object> by group's field, each code's words
     */
    public function forCounts(array $counts, string $locale): array
    {
        $words = [];

        foreach (NeedKind::cases() as $kind) {
            $codes = $counts[$kind->field()] ?? null;

            if (\is_array($codes) || \is_object($codes)) {
                $words[$kind->field()] = (object) Dict\from_entries(Vec\map(
                    Vec\keys(\get_object_vars((object) $codes)),
                    fn (int|string $code): array => [(string) $code, $this->of($kind, (string) $code, $locale)],
                ));
            }
        }

        return $words;
    }
}
