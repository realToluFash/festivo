<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

/** A guest automatic message whose channels its own switches decide, not the guest's invitation (sc-4329). */
interface GuestChannelsInterface
{
    /** @param array<string, mixed> $payload */
    public function emails(array $payload): bool;

    /** @param array<string, mixed> $payload */
    public function texts(array $payload): bool;
}
