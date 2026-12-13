<?php

declare(strict_types=1);

namespace App\AI\Tool;

use Psl\Vec;

/** What a propose tool answers: parts as it made them, each checked against the tool's declared shape and the person's reach before any leaves (sc-3985), and the parts the tool itself left out, each with the translation key of its reason. */
final readonly class Proposal
{
    /** @var list<mixed> */
    public array $parts;

    /** @var list<array{part: mixed, reason: string}> */
    public array $leftOut;

    /**
     * @param list<mixed>                              $parts
     * @param list<array{part: mixed, reason: string}> $leftOut
     */
    public function __construct(array $parts = [], array $leftOut = [])
    {
        $this->parts = Vec\values($parts);
        $this->leftOut = Vec\values($leftOut);
    }
}
