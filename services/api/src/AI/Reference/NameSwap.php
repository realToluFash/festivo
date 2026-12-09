<?php

declare(strict_types=1);

namespace App\AI\Reference;

use LogicException;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Transliterator;

/** Full names and Greet as match in any case, a first name alone only capitalised ("a grace period" stays), accents never matter, an elision before and a possessive after are no shield ("d’Adaeze", "Grace’s"); a shared name becomes every reference (sc-3984). */
final class NameSwap
{
    private const string WORD = '[\p{L}\p{M}\p{N}]+(?:[\'’\-][\p{L}\p{M}\p{N}]+)*';

    private const string ELISION = '/^([dl][\'’])(.+)$/iu';

    private const string POSSESSIVE = '/^(.+)([\'’]s)$/iu';

    /** @var array<string, list<ReadableGuest>> */
    private array $named = [];

    /** @var array<string, list<ReadableGuest>> */
    private array $firstNamed = [];

    private int $longest = 0;

    private static ?Transliterator $fold = null;

    /** @param array<string, ReadableGuest> $guests */
    public function __construct(
        array $guests,
        private readonly ReferenceBook $references,
    ) {
        foreach ($guests as $guest) {
            $full = self::words($guest->fullName);
            $this->add($this->named, $full, $guest);
            $this->add($this->named, self::words($guest->greetAs ?? ''), $guest);

            if (Iter\count($full) > 1) {
                $this->add($this->firstNamed, [$full[0]], $guest);
            }
        }
    }

    public function text(string $text): string
    {
        if (0 === $this->longest) {
            return $text;
        }

        $parts = self::split($text);
        $swapped = $parts[0];
        $at = 1;

        while ($at < Iter\count($parts)) {
            [$guests, $taken, $before, $after] = $this->match($parts, $at);

            if ([] === $guests) {
                $swapped .= $parts[$at] . $parts[$at + 1];
                $at += 2;
                continue;
            }

            $span = 2 * $taken;
            $swapped .= $before . Str\join(Vec\map($guests, fn (ReadableGuest $guest): string => $this->references->of($guest->id, $guest->eventId)), ' or ') . $after . $parts[$at + $span - 1];
            $at += $span;
        }

        return $swapped;
    }

    public function value(mixed $value): mixed
    {
        return match (true) {
            \is_string($value) => $this->text($value),
            \is_array($value) => Dict\map($value, $this->value(...)),
            default => $value,
        };
    }

    /**
     * @param list<string> $parts a gap, then a word and the gap after it, again and again
     *
     * @return array{list<ReadableGuest>, int, string, string} the longest name starting at `$at`, its word count, and the elision before it and the possessive after it that stay as typed
     */
    private function match(array $parts, int $at): array
    {
        $left = Math\div(Iter\count($parts) - $at + 1, 2);

        for ($n = Math\minva($this->longest, $left); $n > 0; --$n) {
            $gaps = Vec\map(Vec\range(1, $n), static fn (int $k): string => $parts[$at + (2 * $k) - 1]);

            if (!Iter\all(Vec\slice($gaps, 0, $n - 1), static fn (string $gap): bool => Regex\matches($gap, '/^\s+$/u'))) {
                continue;
            }

            $words = Vec\map(Vec\range(0, $n - 1), static fn (int $k): string => $parts[$at + (2 * $k)]);

            foreach (self::trimmings($words) as [$before, $name, $after]) {
                $key = Str\join(Vec\map($name, self::fold(...)), ' ');
                $guests = [...$this->named[$key] ?? [], ...1 === $n && self::capitalised($name[0]) ? $this->firstNamed[$key] ?? [] : []];

                if ([] !== $guests) {
                    return [Vec\unique_by($guests, static fn (ReadableGuest $guest): string => $guest->id->toRfc4122()), $n, $before, $after];
                }
            }
        }

        return [[], 0, '', ''];
    }

    /**
     * The words as typed first, then without an elided article before them ("d’Adaeze") and a possessive after them ("Grace’s"), so a name holding an apostrophe of its own (O’Brien) still matches whole.
     *
     * @param non-empty-list<string> $words
     *
     * @return list<array{string, non-empty-list<string>, string}>
     */
    private static function trimmings(array $words): array
    {
        $last = Iter\count($words) - 1;
        $elided = Regex\first_match($words[0], self::ELISION);
        $possessive = Regex\first_match($words[$last], self::POSSESSIVE);
        $ways = [['', $words, '']];

        if (null !== $elided) {
            $ways[] = [$elided[1], [$elided[2], ...Vec\drop($words, 1)], ''];
        }

        if (null !== $possessive) {
            foreach ($ways as [$before, $name]) {
                $name[$last] = 0 === $last && '' !== $before ? Str\strip_suffix($name[0], $possessive[2]) : $possessive[1];
                $ways[] = [$before, $name, $possessive[2]];
            }
        }

        return $ways;
    }

    /** @return list<string> words at the odd places */
    private static function split(string $text): array
    {
        // @mago-expect lint:psl-regex-functions Psl's split drops the words it splits on, and the swap rebuilds the text from both
        return Type\vec(Type\string())->coerce(\preg_split('/(' . self::WORD . ')/u', $text, -1, \PREG_SPLIT_DELIM_CAPTURE));
    }

    /**
     * @param array<string, list<ReadableGuest>> $index
     * @param list<string>                       $words folded
     */
    private function add(array &$index, array $words, ReadableGuest $guest): void
    {
        if ([] === $words) {
            return;
        }

        $key = Str\join($words, ' ');

        if (Iter\any($index[$key] ?? [], static fn (ReadableGuest $already): bool => $already->id->equals($guest->id))) {
            return;
        }

        $index[$key][] = $guest;
        $this->longest = Math\maxva($this->longest, Iter\count($words));
    }

    /** @return list<string> */
    private static function words(string $name): array
    {
        return Vec\map(Regex\every_match($name, '/' . self::WORD . '/u') ?? [], static fn (array $match): string => self::fold($match[0]));
    }

    private static function fold(string $word): string
    {
        self::$fold ??= Transliterator::create('NFD; [:Nonspacing Mark:] Remove; NFC; Lower()') ?? throw new LogicException('No accent-folding transliterator.');

        return (string) self::$fold->transliterate($word);
    }

    private static function capitalised(string $word): bool
    {
        $first = Str\slice($word, 0, 1);

        return Str\uppercase($first) === $first && Str\lowercase($first) !== $first;
    }
}
