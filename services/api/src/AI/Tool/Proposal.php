<?php

declare(strict_types=1);

namespace App\AI\Tool;

use Psl\Vec;

/** What a propose tool answers: parts as it made them, each checked against the tool's declared shape and the person's reach before any leaves (sc-3985). */
final readonly class Proposal
{
    /** @var list<mixed> */
    public array $parts;

    public function __construct(mixed ...$parts)
    {
        $this->parts = Vec\values($parts);
    }
}
