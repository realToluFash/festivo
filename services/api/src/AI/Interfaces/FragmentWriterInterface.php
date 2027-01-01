<?php

declare(strict_types=1);

namespace App\AI\Interfaces;

use App\AI\Exception\TurnStopped;

/** Where an answer's text goes as the model writes it, when the asker takes it as a stream (sc-3988). */
interface FragmentWriterInterface
{
    /** @throws TurnStopped the asker has gone, so the provider call ends here */
    public function write(string $fragment): void;

    /**
     * Called while the model works without writing, so a Stop reaches the provider call before the first word.
     *
     * @throws TurnStopped
     */
    public function pulse(): void;

    public function hasWritten(): bool;
}
