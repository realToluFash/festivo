<?php

declare(strict_types=1);

namespace App\Domain\Organisation\SingleSignOn;

use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** Origins allowed past the https and private-network checks, each as `api-origin[=browser-origin]`; none in production. */
final readonly class SignOnSandbox
{
    /** @var array<non-empty-string, non-empty-string> the browser's origin, by the origin the API reaches */
    private array $origins;

    public function __construct(string $origins)
    {
        $pairs = Vec\filter_nulls(Vec\map(Str\split($origins, ','), static function (string $entry): ?array {
            [$reached, $browser] = [...Str\split(Str\trim($entry), '=', 2), ''];
            $reached = self::originOf($reached);

            return null === $reached ? null : [$reached, self::originOf($browser) ?? $reached];
        }));

        $this->origins = Dict\from_entries($pairs);
    }

    public function allows(string $url): bool
    {
        $origin = self::originOf($url);

        return null !== $origin && isset($this->origins[$origin]);
    }

    /** Where a browser opens this address: a sandbox address at the origin the browser reaches, any other as it is. */
    public function forBrowser(string $url): string
    {
        $origin = self::originOf($url);
        $browser = null === $origin ? null : $this->origins[$origin] ?? null;

        return null === $browser ? $url : $browser . Str\slice($url, Str\length($origin ?? ''));
    }

    /** @return non-empty-string|null scheme, host and any port, lower-cased, when the address is a whole http(s) one */
    private static function originOf(string $url): ?string
    {
        $parts = \parse_url(Str\trim($url));

        if (!\is_array($parts) || !isset($parts['scheme'], $parts['host']) || !Iter\contains(['http', 'https'], Str\lowercase($parts['scheme']))) {
            return null;
        }

        $origin = Str\lowercase($parts['scheme'] . '://' . $parts['host']) . (isset($parts['port']) ? ':' . $parts['port'] : '');

        return Type\non_empty_string()->coerce($origin);
    }
}
