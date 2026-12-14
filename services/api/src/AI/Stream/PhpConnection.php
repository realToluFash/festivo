<?php

declare(strict_types=1);

namespace App\AI\Stream;

use App\AI\Interfaces\AskerConnectionInterface;

final readonly class PhpConnection implements AskerConnectionInterface
{
    public function isClosed(): bool
    {
        return 1 === \connection_aborted();
    }
}
