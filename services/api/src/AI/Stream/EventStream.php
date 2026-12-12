<?php

declare(strict_types=1);

namespace App\AI\Stream;

use App\AI\Exception\TurnStopped;
use App\AI\Interfaces\AskerConnectionInterface;
use App\AI\Interfaces\FragmentWriterInterface;
use Psl\Json;

/** One turn as server-sent events: `text` fragments, then `proposal`, `looked_at`, `usage` and `done`, or `error` (sc-3988). */
final class EventStream implements FragmentWriterInterface
{
    private string $written = '';

    public function __construct(
        private readonly AskerConnectionInterface $connection,
    ) {
    }

    public function write(string $fragment): void
    {
        if ('' === $fragment) {
            $this->pulse();

            return;
        }

        $this->event('text', ['text' => $fragment]);
        $this->written .= $fragment;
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
