<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Exception\TurnStopped;
use App\AI\Interfaces\FragmentWriterInterface;
use Psl\Iter;

/** Keeps each fragment written, and stops the turn after the nth, as a Stop would (sc-3988). */
final class CollectingWriter implements FragmentWriterInterface
{
    /** @var list<string> */
    public array $fragments = [];

    public function __construct(
        private readonly ?int $stopAfter = null,
    ) {
    }

    public function write(string $fragment): void
    {
        $this->fragments[] = $fragment;

        if (Iter\count($this->fragments) === $this->stopAfter) {
            throw new TurnStopped();
        }
    }

    public function pulse(): void
    {
    }

    public function hasWritten(): bool
    {
        return [] !== $this->fragments;
    }
}
