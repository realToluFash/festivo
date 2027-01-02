<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Model;

/** The bell's count with the order it was worked out in: a bell keeps the highest `version` it has seen, so a count delivered late never replaces a newer one (sc-21805). */
final readonly class UnreadCount
{
    public function __construct(
        public int $count,
        public int $version,
    ) {
    }

    /** @return array{unreadCount: int, unreadVersion: int} */
    public function toArray(): array
    {
        return ['unreadCount' => $this->count, 'unreadVersion' => $this->version];
    }
}
