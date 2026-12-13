<?php

declare(strict_types=1);

namespace App\AI\Tool;

use Psl\Vec;

/** What a propose tool answers: parts as it made them, each checked against the tool's declared shape and the person's reach before any leaves (sc-3985), and what the tool itself took out of the model's plan, each with the translation key of its reason and that reason's parameters. */
final readonly class Proposal
{
    /** @var list<mixed> */
    public array $parts;

    /**
     * @param list<mixed>                                                                  $parts
     * @param list<array{part: mixed, reason: string, parameters?: array<string, string>}> $leftOut
     */
    public function __construct(array $parts = [], public array $leftOut = [])
    {
        $this->parts = Vec\values($parts);
    }
}
