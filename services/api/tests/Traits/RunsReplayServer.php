<?php

declare(strict_types=1);

namespace App\Tests\Traits;

use Psl\Async;
use Psl\DateTime\Duration;
use Psl\File;
use Psl\Filesystem;
use Psl\Str;
use Psl\TCP;
use RuntimeException;

/** A `php -S` serving recorded provider answers, so the real SDK is fed a real response without leaving the machine. */
trait RunsReplayServer
{
    /** @var resource|null */
    private static $replayServer;

    /** @var non-empty-string|null */
    private static ?string $replayLog = null;

    private static function freePort(): int
    {
        $listener = TCP\listen('127.0.0.1');
        $port = $listener->getLocalAddress()->port ?? throw new RuntimeException('No free port.');
        $listener->close();

        return $port;
    }

    private static function startReplay(string $router): int
    {
        $port = self::freePort();
        self::$replayLog = Filesystem\create_temporary_file(prefix: 'replay-');
        self::$replayServer = \proc_open(
            ['php', '-S', '127.0.0.1:' . $port, $router],
            [1 => ['file', '/dev/null', 'w'], 2 => ['file', self::$replayLog, 'w']],
            $pipes,
        ) ?: throw new RuntimeException('The replay server did not start.');

        for ($i = 0; $i < 100; ++$i) {
            if (Str\contains(File\read(self::$replayLog), 'started')) {
                return $port;
            }

            Async\sleep(Duration::milliseconds(100));
        }

        throw new RuntimeException('The replay server is not listening.');
    }

    private static function stopReplay(): void
    {
        if (null !== self::$replayServer) {
            \proc_terminate(self::$replayServer);
            \proc_close(self::$replayServer);
            self::$replayServer = null;
        }

        if (null !== self::$replayLog) {
            Filesystem\delete_file(self::$replayLog);
            self::$replayLog = null;
        }
    }
}
