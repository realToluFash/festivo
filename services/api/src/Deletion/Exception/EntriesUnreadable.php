<?php

declare(strict_types=1);

namespace App\Deletion\Exception;

use Psl\Iter;
use Psl\Str;
use RuntimeException;

/** Entries in the record of deletions or of guest erasures that a restore cannot replay until a person has looked at them (sc-159352). */
final class EntriesUnreadable extends RuntimeException
{
    /** @param non-empty-list<string> $keys */
    public function __construct(
        public readonly array $keys,
    ) {
        parent::__construct(Str\format('%d entries could not be read: %s.', Iter\count($keys), Str\join($keys, ', ')));
    }
}
