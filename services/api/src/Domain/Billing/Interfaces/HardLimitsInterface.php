<?php

declare(strict_types=1);

namespace App\Domain\Billing\Interfaces;

use App\Entity\Event;
use App\Entity\Organisation;
use App\Enum\CatalogueLimit;

/** Called inside the transaction that makes the thing, so two requests never both take the last place (sc-3930). */
interface HardLimitsInterface
{
    /** Refused 403 `plan_limit_reached` when one more Live or Paused event would pass the plan's live events. */
    public function requireLiveRoom(Organisation $organisation): void;

    /** Refused 403 `event_capacity_reached` past the ceiling, else 403 `plan_limit_reached` past the plan's people per event. */
    public function requirePeopleRoom(Event $event, int $adding): void;

    /** @return array{plan: string, allowed: ?int, people: int, organisationId: string, onContract: bool} the people per event the plan allows (null for no limit) beside those on the list, for a client to show the room left before it asks (sc-7579) and to offer Ask an owner past it (sc-100169) */
    public function peopleRoom(Event $event): array;

    /** @return array{plan: string, used: int, allowed: ?int} what a hard limit counts now beside what the plan allows (null for no limit); people per event is `$event`'s (sc-100169) */
    public function standing(Organisation $organisation, CatalogueLimit $limit, ?Event $event): array;

    public function requireRoomForCopy(Organisation $organisation, int $people): void;

    /** The team seats the refusals below count: active members and pending invitations, read without the lock they take (sc-3934). */
    public function seatsUsed(Organisation $organisation): int;

    /** Refused 403 `plan_limit_reached` when active members and pending invitations fill the plan's team seats. */
    public function requireSeatToInvite(Organisation $organisation): void;

    /** As an invitation sent: a request still awaiting approval holds no seat until it is approved. */
    public function requireSeatToApprove(Organisation $organisation): void;

    /** As an invitation sent: a suspended member holds no seat until restored. */
    public function requireSeatToRestore(Organisation $organisation): void;

    public function requireSeatToAccept(Organisation $organisation): void;
}
