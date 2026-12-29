<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Export;

use Closure;

final readonly class DownloadedArchive
{
    /**
     * @param resource         $file the whole archive, from PreparedFiles::fetched()
     * @param ?Closure(): void $sent told once the archive is sent whole
     */
    public function __construct(
        public string $name,
        public mixed $file,
        public ?Closure $sent = null,
    ) {
    }
}
