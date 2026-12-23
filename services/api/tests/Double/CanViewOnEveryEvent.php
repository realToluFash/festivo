<?php

declare(strict_types=1);

namespace App\Tests\Double;

use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Http\Access\EventScope;
use App\Http\Access\Grants;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use DateTimeImmutable;
use Symfony\Component\Uid\Uuid;

/** A Member who is Can view on each of the events given, and on nothing else. */
final readonly class CanViewOnEveryEvent implements MembershipDirectoryInterface
{
    /** @param list<Uuid> $events */
    public function __construct(
        private array $events,
    ) {
    }

    public function grantsIn(User $user, Uuid $organisationId): ?Grants
    {
        return Grants::only([]);
    }

    public function grantsOnEvent(User $user, Uuid $organisationId, Uuid $eventId): ?Grants
    {
        return Grants::onEvent(EventRole::CanView);
    }

    public function linkEndedWithTheEvent(User $user, Uuid $eventId): bool
    {
        return false;
    }

    public function isOutsideIn(User $user, Uuid $organisationId): bool
    {
        return false;
    }

    public function eventScopeIn(User $user, Uuid $organisationId): ?EventScope
    {
        $organisation = new Organisation('Ìrè Events', 'NG', 'NGN', 'Africa/Lagos', 'hello@ire.events', 'en');
        $member = new Membership($organisation, $user, new Role($organisation, SeededRole::Member), MembershipStatus::Active, new DateTimeImmutable());
        $byEvent = [];

        foreach ($this->events as $eventId) {
            $byEvent[$eventId->toRfc4122()] = Grants::onEvent(EventRole::CanView);
        }

        return new EventScope($member, Grants::only([]), $byEvent);
    }
}
