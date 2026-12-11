<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use Psl\Json;

/** An invented event as the API would read it: what the organiser is looking at, each tool's answer, its guests and its own links (sc-3986). No real guest is ever one. */
final readonly class Fixture
{
    /**
     * @param array<string, mixed> $resources   what each URI reads, by URI, guests already under their references
     * @param array<string, mixed> $toolResults what each tool answers, by tool name
     * @param list<FixtureGuest>   $guests
     * @param list<string>         $links       the event's own links
     */
    public function __construct(
        public array $resources,
        public array $toolResults,
        public array $guests,
        public array $links,
    ) {
    }

    public function eventId(): string
    {
        return '00000000-0000-7000-8000-000000000e01';
    }

    /** Everything the model is given, as text, for the checks that compare against it. */
    public function text(): string
    {
        return Json\encode([$this->resources, $this->toolResults]);
    }
}
