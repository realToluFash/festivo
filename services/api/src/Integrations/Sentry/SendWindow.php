<?php

declare(strict_types=1);

namespace App\Integrations\Sentry;

use DateTimeImmutable;
use Psl\File;
use Psl\Filesystem;
use Psl\Hash;
use Psl\Str;

/**
 * At most one event of a kind every ten minutes from this container (sc-86645), so one flood cannot use up
 * Sentry's month. A file per kind in the container's own var directory, so every PHP worker and every
 * console run in the container counts against the same window, and none in another container.
 */
final readonly class SendWindow
{
    public const int SECONDS = 600;

    /**
     * @param non-empty-string $directory
     */
    public function __construct(
        private string $directory,
    ) {
    }

    /**
     * A window that cannot be read lets the event through: a missed alert costs more than an extra event.
     */
    public function claim(string $kind, DateTimeImmutable $at): bool
    {
        try {
            Filesystem\create_directory($this->directory, 0o700);
            $file = File\open_read_write($this->directory . '/' . Hash\hash($kind, Hash\Algorithm::Sha256), File\WriteMode::OpenOrCreate);
            $lock = $file->lock(File\LockType::Exclusive);
        } catch (\Throwable) {
            return true;
        }

        try {
            $last = Str\to_int(Str\trim_left($file->readAll(), '0')) ?? 0;
            if ($at->getTimestamp() - $last < self::SECONDS) {
                return false;
            }

            $file->seek(0);
            $file->writeAll(Str\format('%020d', $at->getTimestamp()));

            return true;
        } catch (\Throwable) {
            return true;
        } finally {
            $lock->release();
            $file->close();
        }
    }
}
