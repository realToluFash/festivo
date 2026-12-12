<?php

declare(strict_types=1);

namespace App\AI\Tool;

/** What a propose tool answers: parts as it made them, each checked against the tool's declared shape and the person's reach before any leaves (sc-3985), the parts its own area's rules already took out, and what the area tells the person beside them. */
final readonly class Proposal
{
    /**
     * @param list<mixed>                              $parts
     * @param list<array{part: mixed, reason: string}> $leftOut each with the translation key of its reason
     * @param array<string, mixed>                     $about
     */
    public function __construct(
        public array $parts = [],
        public array $leftOut = [],
        public array $about = [],
    ) {
    }
}
