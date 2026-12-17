<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Interfaces\AskerConnectionInterface;

/** An asker who closes the stream from the nth time the server looks, as Stop or a dropped connection would (sc-3988). */
final class ClosingConnection implements AskerConnectionInterface
{
    public int $looks = 0;

    public function __construct(
        private readonly ?int $closedFromLook = null,
    ) {
    }

    public function isClosed(): bool
    {
        ++$this->looks;

        return null !== $this->closedFromLook && $this->looks >= $this->closedFromLook;
    }
}
