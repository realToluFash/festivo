<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link\Text\Model;

/** What a press of Text the link or Text links to {n} started (sc-77904), each person counted in one line only: sending at once, held for credits, or waiting until a time of day their time. */
final readonly class StaffTextResult
{
    private function __construct(
        public int $sending,
        public int $held,
        public int $waits,
        public ?string $until,
        public int $noMobile,
        public int $stopped,
    ) {
    }

    public static function none(): self
    {
        return new self(0, 0, 0, null, 0, 0);
    }

    /** @param ?array{0: 'sending'|'held'|'waits'|'unpriced', 1: ?string} $outcome null for a person passed by; one with no price to send at is on none of the lines, and their row says why */
    public function with(?array $outcome): self
    {
        return match ($outcome[0] ?? null) {
            'sending' => new self($this->sending + 1, $this->held, $this->waits, $this->until, $this->noMobile, $this->stopped),
            'held' => new self($this->sending, $this->held + 1, $this->waits, $this->until, $this->noMobile, $this->stopped),
            'waits' => new self($this->sending, $this->held, $this->waits + 1, $this->until ?? $outcome[1] ?? null, $this->noMobile, $this->stopped),
            default => $this,
        };
    }

    public function skipping(int $noMobile, int $stopped): self
    {
        return new self($this->sending, $this->held, $this->waits, $this->until, $noMobile, $stopped);
    }

    /** @return array<string, mixed> */
    public function toArray(): array
    {
        return [
            'sending' => $this->sending,
            'held' => $this->held,
            'waits' => $this->waits,
            'until' => $this->until,
            'noMobile' => $this->noMobile,
            'stopped' => $this->stopped,
        ];
    }
}
