<?php

declare(strict_types=1);

namespace App\Tests\Double;

use Closure;
use Psl\Str;

/** Runs `$happens` once, just before the next statement that starts as `$statement` does and ends as `$ending` does: what another request commits between two steps of one service. */
final class BeforeStatement
{
    public string $statement = '';

    public string $ending = '';

    public ?Closure $happens = null;

    public function reached(string $sql): void
    {
        if (null === $this->happens || !Str\starts_with($sql, $this->statement) || ('' !== $this->ending && !Str\ends_with($sql, $this->ending))) {
            return;
        }

        $happens = $this->happens;
        $this->happens = null;
        $happens();
    }
}
