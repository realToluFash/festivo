<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\Entity\User;
use Symfony\Component\Uid\Uuid;

/** Who asked, in which conversation: an event's, which reaches only that event, or an organisation's. */
final readonly class ToolScope
{
    public function __construct(
        public User $user,
        public Uuid $organisationId,
        public ?Uuid $eventId,
    ) {
    }
}
