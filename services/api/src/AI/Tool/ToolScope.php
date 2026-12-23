<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\Entity\User;
use App\Enum\Permission;
use Symfony\Component\Uid\Uuid;

/** Who asked, in which conversation: an event's, which reaches only that event, or an organisation's; and, once a tool runs, the permission that tool names. */
final readonly class ToolScope
{
    public function __construct(
        public User $user,
        public Uuid $organisationId,
        public ?Uuid $eventId,
        public ?Permission $permission = null,
    ) {
    }

    public function running(Permission $permission): self
    {
        return new self($this->user, $this->organisationId, $this->eventId, $permission);
    }
}
