<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Entity\Event;
use App\Enum\AnswerDue;
use DateTimeImmutable;

/** What each guest on the list still owes as things stand, as the guest scope knows it (sc-3974), so Reminders to answer resolves its audience when it goes. */
interface AnswersOwedInterface
{
    /** @return array<string, list<AnswerDue>> by the id of the guest on the list, never a companion */
    public function owed(Event $event, DateTimeImmutable $now): array;
}
