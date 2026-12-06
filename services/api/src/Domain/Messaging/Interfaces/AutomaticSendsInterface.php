<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Entity\Event;

/** The automatic messages an event has sent, as the guest scope records them (sc-3974), so Messages lists each one beside the host's own. */
interface AutomaticSendsInterface
{
    /** @return list<array<string, mixed>> newest first, each with its counts only */
    public function list(Event $event): array;

    /** @return ?string the automatic send's name in Messages, such as `reminders`, when a delivery of `$notificationType` is one of its */
    public function nameOf(string $notificationType): ?string;

    /** @return array<string, mixed>|null every guest in that day's audience with their delivery, or null when it sent nothing */
    public function details(Event $event, string $day, bool $addresses): ?array;
}
