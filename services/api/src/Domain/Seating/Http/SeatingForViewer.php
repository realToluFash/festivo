<?php

declare(strict_types=1);

namespace App\Domain\Seating\Http;

use App\Entity\Event;
use App\Entity\SeatingPlan;
use App\Entity\User;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;

final readonly class SeatingForViewer
{
    public function __construct(
        private SeatingSerialiser $seatingSerialiser,
        private MembershipDirectoryInterface $membershipDirectory,
    ) {
    }

    /** @return array<string, mixed> */
    public function seating(Event $event, ?SeatingPlan $plan, User $viewer): array
    {
        $grants = $this->membershipDirectory->grantsOnEvent($viewer, $event->getOrganisation()->getId(), $event->getId());
        $canReadAccessRequests = true === $grants?->allows(Permission::SeatingManage) && $grants->allows(Permission::GuestsManage);

        return $this->seatingSerialiser->seating($event, $plan, $canReadAccessRequests);
    }
}
