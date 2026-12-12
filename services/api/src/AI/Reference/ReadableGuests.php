<?php

declare(strict_types=1);

namespace App\AI\Reference;

use App\AI\Interfaces\GuestNamesInterface;
use App\AI\Tool\ToolScope;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use Psl\Dict;
use Psl\Vec;

/** The guests a person may read in one chat's scope, by `guests.read`: on an event's chat that event's, on an organisation's every event of it where they hold it (sc-3984). */
final readonly class ReadableGuests
{
    public function __construct(
        private MembershipDirectoryInterface $membershipDirectory,
        private GuestNamesInterface $guestNames,
    ) {
    }

    /** @return array<string, ReadableGuest> by id */
    public function in(ToolScope $scope): array
    {
        if (null !== $scope->eventId) {
            $grants = $this->membershipDirectory->grantsOnEvent($scope->user, $scope->organisationId, $scope->eventId);
            $events = null !== $grants && $grants->holds(Permission::GuestsRead) ? [$scope->eventId] : [];
        } else {
            $eventScope = $this->membershipDirectory->eventScopeIn($scope->user, $scope->organisationId);
            $events = null === $eventScope ? [] : $eventScope->eventsHolding(Permission::GuestsRead);
        }

        return Dict\from_entries(Vec\map($this->guestNames->onListsIn($scope->organisationId, $events), static fn (ReadableGuest $guest): array => [$guest->id->toRfc4122(), $guest]));
    }
}
