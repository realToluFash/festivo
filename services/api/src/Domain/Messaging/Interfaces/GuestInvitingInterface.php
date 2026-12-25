<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Entity\Event;
use App\Entity\Guest;

/** What Soirely's invitation needs of a guest's invited state (sc-3971): whether the event invites, and Invited once it has gone. */
interface GuestInvitingInterface
{
    /** Refused 409 `event_state_invalid` unless the event's phase allows inviting. */
    public function assertInvitable(Event $event): void;

    /** "Invited by Soirely's message", once the invitation to this guest has gone. */
    public function byMessage(Guest $guest): void;
}
