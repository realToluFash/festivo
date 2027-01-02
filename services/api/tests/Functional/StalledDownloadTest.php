<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Json;
use Psl\Shell;
use Psl\Type;

/** Reads the image's own server configuration: Caddy's default cuts a stalled reader off after a minute. */
final class StalledDownloadTest extends TestCase
{
    private const int TEN_MINUTES_IN_NANOSECONDS = 600_000_000_000;

    #[Test]
    public function aDownloadWhoseReaderStallsIsHeldForTenMinutes(): void
    {
        $adapted = Shell\execute('frankenphp', ['adapt', '--config', '/etc/frankenphp/Caddyfile', '--adapter', 'caddyfile']);

        $servers = Type\shape([
            'apps' => Type\shape([
                'http' => Type\shape([
                    'servers' => Type\non_empty_dict(Type\string(), Type\shape([
                        'write_idle_timeout' => Type\optional(Type\int()),
                    ], true)),
                ], true),
            ], true),
        ], true)->coerce(Json\decode($adapted))['apps']['http']['servers'];

        foreach ($servers as $name => $server) {
            self::assertSame(self::TEN_MINUTES_IN_NANOSECONDS, $server['write_idle_timeout'] ?? null, $name);
        }
    }
}
