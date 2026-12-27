<?php

declare(strict_types=1);

namespace App\AI\Interfaces;

interface AskerConnectionInterface
{
    /** True once the asker has closed the stream: Stop, or a dropped connection, read after the last flush (sc-3988). */
    public function isClosed(): bool;
}
