<?php

declare(strict_types=1);

namespace App\AI\Stream;

use App\AI\Exception\TurnStopped;
use App\AI\Interfaces\AskerConnectionInterface;
use App\AI\Interfaces\FragmentWriterInterface;
use Closure;
use Psl\Dict;
use Psl\Json;
use Psl\Regex;

/** One turn as server-sent events: `text` fragments, then `proposal`, `looked_at`, `usage` and `done`, or `error` (sc-3988). */
final class EventStream implements FragmentWriterInterface
{
    private string $written = '';

    /** @var array<string, true> */
    private array $named = [];

    /** @param Closure(string): array<string, array{guestId: string, name: string}>|null $names each guest reference in the text so far that resolves for the asker */
    public function __construct(
        private readonly AskerConnectionInterface $connection,
        private readonly ?Closure $names = null,
    ) {
    }

    public function write(string $fragment): void
    {
        if ('' === $fragment) {
            $this->pulse();

            return;
        }

        $this->written .= $fragment;
        $this->event('text', ['text' => $fragment, 'references' => (object) $this->newNames()]);
        $this->stopIfClosed();
    }

    public function pulse(): void
    {
        $this->send(": working\n\n");
        $this->stopIfClosed();
    }

    public function hasWritten(): bool
    {
        return '' !== $this->written;
    }

    public function written(): string
    {
        return $this->written;
    }

    /** @param array<string, mixed> $data */
    public function event(string $name, array $data): void
    {
        $this->send('event: ' . $name . "\ndata: " . Json\encode($data) . "\n\n");
    }

    public function isClosed(): bool
    {
        return $this->connection->isClosed();
    }

    /** @return array<string, array{guestId: string, name: string}> a reference is named once, and not while the text may still be adding to it */
    private function newNames(): array
    {
        if (null === $this->names) {
            return [];
        }

        $fresh = Dict\filter_keys(($this->names)(Regex\replace($this->written, '/[\p{L}\p{N}_]+$/u', '')), fn (string $reference): bool => !isset($this->named[$reference]));
        $this->named += Dict\map($fresh, static fn (): bool => true);

        return $fresh;
    }

    private function stopIfClosed(): void
    {
        if ($this->connection->isClosed()) {
            throw new TurnStopped();
        }
    }

    private function send(string $frame): void
    {
        // @mago-expect lint:psl-output Psl writes to php://stdout under the CLI, past the output buffer the kernel browser reads the response from
        echo $frame;

        if (\ob_get_level() > 0) {
            \ob_flush();
        }

        \flush();
    }
}
