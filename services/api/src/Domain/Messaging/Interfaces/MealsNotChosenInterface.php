<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Entity\Event;
use App\Entity\Guest;
use DateTimeImmutable;

/** Who is coming with a course that asks still unanswered, as the menu's scope knows it (sc-80901). */
interface MealsNotChosenInterface
{
    /** @return list<Guest> each person once, however many courses they have left */
    public function people(Event $event): array;

    /** @return list<array{person: Guest, by: DateTimeImmutable}> each person with a course still open at $at unanswered, and when the soonest of those closes */
    public function stillOpen(Event $event, DateTimeImmutable $at): array;
}
