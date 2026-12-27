<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Locale\SupportedLocales;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Iter;
use Psl\Str\Byte;

/**
 * Parity across every server catalogue, not just the error one.
 *
 * A key present in English and missing elsewhere falls back and renders fine,
 * which is the right behaviour for the reader and the reason nobody notices. It
 * has to be a failing test or it is nothing.
 */
final class ServerCatalogueParityTest extends TestCase
{
    #[Test]
    public function everyDomainExistsInEveryLocale(): void
    {
        foreach ($this->domains() as $domain) {
            foreach (SupportedLocales::ALL as $locale) {
                self::assertFileExists(
                    $this->path($domain, $locale),
                    "Domain '{$domain}' has no catalogue for '{$locale}'",
                );
            }
        }
    }

    #[Test]
    public function everyDomainHasTheSameKeysInEveryLocale(): void
    {
        foreach ($this->domains() as $domain) {
            $reference = \array_keys($this->load($domain, SupportedLocales::DEFAULT));
            \sort($reference);

            foreach (SupportedLocales::ALL as $locale) {
                $keys = \array_keys($this->load($domain, $locale));
                \sort($keys);

                self::assertSame(
                    $reference,
                    $keys,
                    "Key set differs in {$domain}.{$locale}: missing "
                    . \implode(', ', \array_diff($reference, $keys))
                    . ' | extra ' . \implode(', ', \array_diff($keys, $reference)),
                );
            }
        }
    }

    /**
     * A message whose slots differ between locales breaks at render time in one
     * language only — the one nobody on the team reads.
     */
    #[Test]
    public function aMessageHasTheSamePlaceholdersInEveryLocale(): void
    {
        foreach ($this->domains() as $domain) {
            $english = $this->load($domain, SupportedLocales::DEFAULT);

            foreach (SupportedLocales::ALL as $locale) {
                foreach ($this->load($domain, $locale) as $key => $message) {
                    self::assertSame(
                        $this->placeholders($english[$key] ?? ''),
                        $this->placeholders($message),
                        "Placeholders differ in {$domain}.{$locale}.{$key}",
                    );
                }
            }
        }
    }

    #[Test]
    public function aPluralBranchesWordsAreNotPlaceholders(): void
    {
        self::assertSame(
            ['count', 'from', 'otherOwners', 'others'],
            $this->placeholders(
                "{from} '{left}' {count, plural, one {it} other {all {count, number, ::group-auto} of them}}"
                . '{otherOwners, plural, =0 {} other { and {others}}}',
            ),
        );
        self::assertSame(['count', 'from'], $this->placeholders('{from} {count, select, a {x} other {y}}'));
    }

    #[Test]
    public function noMessageIsEmpty(): void
    {
        foreach ($this->domains() as $domain) {
            foreach (SupportedLocales::ALL as $locale) {
                foreach ($this->load($domain, $locale) as $key => $message) {
                    self::assertNotSame('', \trim($message), "{$domain}.{$locale}.{$key} is empty");
                }
            }
        }
    }

    /** @return list<string> */
    private function domains(): array
    {
        $domains = [];
        foreach (\glob($this->dir() . '/*.' . SupportedLocales::DEFAULT . '.json') ?: [] as $path) {
            $domains[] = \basename($path, '.' . SupportedLocales::DEFAULT . '.json');
        }

        self::assertNotEmpty($domains, 'No catalogues found at all');

        return $domains;
    }

    /** @return list<string> */
    private function placeholders(string $message): array
    {
        $found = [];
        $at = 0;
        $this->readText($message, $at, $found);
        $unique = \array_values(\array_unique($found));
        \sort($unique);

        return $unique;
    }

    /** @param list<string> $found */
    private function readText(string $message, int &$at, array &$found): void
    {
        $length = Byte\length($message);
        while ($at < $length) {
            $char = $message[$at];
            if ("'" === $char) {
                $this->skipQuoted($message, $at);
            } elseif ('{' === $char) {
                ++$at;
                $this->readArgument($message, $at, $found);
            } elseif ('}' === $char) {
                ++$at;

                return;
            } else {
                ++$at;
            }
        }
    }

    /** @param list<string> $found */
    private function readArgument(string $message, int &$at, array &$found): void
    {
        $found[] = $this->token($message, $at, '[^\s,{}]+');
        if ($this->take($message, $at, '}') || !$this->take($message, $at, ',')) {
            return;
        }

        $type = $this->token($message, $at, '[a-zA-Z]+');
        if ($this->take($message, $at, '}') || !$this->take($message, $at, ',')) {
            return;
        }

        if (!Iter\contains(['plural', 'select', 'selectordinal'], $type)) {
            $this->token($message, $at, '[^}]*');
            $this->take($message, $at, '}');

            return;
        }

        while ($at < Byte\length($message) && !$this->take($message, $at, '}')) {
            $selector = $this->token($message, $at, '[^\s{}]+');
            if (!$this->take($message, $at, '{')) {
                if ('' === $selector) {
                    ++$at;
                }

                continue;
            }
            $this->readText($message, $at, $found);
        }
    }

    private function skipQuoted(string $message, int &$at): void
    {
        $next = $message[$at + 1] ?? '';
        if ("'" === $next || !Iter\contains(['{', '}', '#', '|'], $next)) {
            $at += "'" === $next ? 2 : 1;

            return;
        }

        $close = Byte\search($message, "'", $at + 1);
        $at = null === $close ? Byte\length($message) : $close + 1;
    }

    private function token(string $message, int &$at, string $pattern): string
    {
        \preg_match('/\G\s*(' . $pattern . ')\s*/', $message, $match, 0, $at);
        $at += Byte\length($match[0] ?? '');

        return $match[1] ?? '';
    }

    private function take(string $message, int &$at, string $char): bool
    {
        if (($message[$at] ?? '') !== $char) {
            return false;
        }
        ++$at;

        return true;
    }

    /** @return array<string, string> */
    private function load(string $domain, string $locale): array
    {
        return \json_decode(
            (string) \file_get_contents($this->path($domain, $locale)),
            true,
            512,
            \JSON_THROW_ON_ERROR,
        );
    }

    private function path(string $domain, string $locale): string
    {
        return $this->dir() . "/{$domain}.{$locale}.json";
    }

    private function dir(): string
    {
        return \dirname(__DIR__, 2) . '/translations';
    }
}
