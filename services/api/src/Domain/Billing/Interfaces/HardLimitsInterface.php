<?php

declare(strict_types=1);

namespace App\Domain\Billing\Interfaces;

use App\Entity\Event;
use App\Entity\Organisation;
use App\Enum\CatalogueLimit;
use DateTimeImmutable;

/** Called inside the transaction that makes the thing, so two requests never both take the last place (sc-3930). */
interface HardLimitsInterface
{
    /** Refused 403 `plan_limit_reached` when one more Live or Paused event would pass the plan's live events. */
    public function requireLiveRoom(Organisation $organisation): void;

    /** Refused 403 `event_capacity_reached` past the ceiling, else 403 `plan_limit_reached` past the plan's people per event. */
    public function requirePeopleRoom(Event $event, int $adding): void;

    /** @return array{plan: string, allowed: ?int, people: int, raised: ?array{planAllowed: int, endsAt: string, until: string}, organisationId: string, onContract: bool, ceiling: int, higherAllowances: list<array{plan: string, allowed: ?int}>} */
    public function peopleRoom(Event $event): array;

    /** @return array{plan: string, used: int, allowed: ?int, raised: ?array{planAllowed: int, endsAt: DateTimeImmutable}} */
    public function standing(Organisation $organisation, CatalogueLimit $limit, ?Event $event): array;

    /** @return ?array{plan: string, allowed: ?int} */
    public function limitLift(Organisation $organisation, CatalogueLimit $limit, int $needed): ?array;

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
