<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use Psl\Str;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** An invented guest: the reference the model reads them by, and the name an organiser types. */
final readonly class FixtureGuest
{
    public function __construct(
        public string $ref,
        public Uuid $id,
        public string $fullName,
        public ?string $greetAs = null,
    ) {
    }

    /** @return list<string> every way an answer could name this guest */
    public function spokenAs(): array
    {
        return [$this->ref, ...$this->names()];
    }

    /** @return list<string> */
    public function names(): array
    {
        return Vec\filter_nulls([$this->fullName, Str\split($this->fullName, ' ')[0] ?? null, $this->greetAs]);
    }
}
