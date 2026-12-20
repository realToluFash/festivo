<?php

declare(strict_types=1);

namespace App\Domain\Organisation;

use App\Entity\User;
use App\Enum\Permission;
use App\Http\Access\EventScope;
use App\Http\Access\Grants;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use Psl\Dict;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** The real directory, plus what a local QA fixture adds for one account on one event: a holder no seeded role makes. Wired in dev alone (sc-196770). */
final readonly class FixtureMembershipDirectory implements MembershipDirectoryInterface
{
    /** @param array<string, array<string, list<string>>> $added permission values, by account id, by event id */
    public function __construct(
        private MembershipDirectory $real,
        private array $added = [],
    ) {
    }

    public function grantsIn(User $user, Uuid $organisationId): ?Grants
    {
        return $this->real->grantsIn($user, $organisationId);
    }

    public function grantsOnEvent(User $user, Uuid $organisationId, Uuid $eventId): ?Grants
    {
        return $this->plus($this->real->grantsOnEvent($user, $organisationId, $eventId), $user, $eventId);
    }

    public function linkEndedWithTheEvent(User $user, Uuid $eventId): bool
    {
        return $this->real->linkEndedWithTheEvent($user, $eventId);
    }

    public function isOutsideIn(User $user, Uuid $organisationId): bool
    {
        return $this->real->isOutsideIn($user, $organisationId);
    }

    public function eventScopeIn(User $user, Uuid $organisationId): ?EventScope
    {
        $scope = $this->real->eventScopeIn($user, $organisationId);

        if (null === $scope || null === $scope->onlyFor) {
            return $scope;
        }

        $byEvent = [];

        foreach (Permission::cases() as $permission) {
            foreach ($scope->eventsHolding($permission) ?? [] as $eventId) {
                $byEvent[$eventId->toRfc4122()] ??= $this->plus($scope->on($eventId), $user, $eventId);
            }
        }

        return new EventScope($scope->onlyFor, $scope->organisation, Dict\filter_nulls($byEvent));
    }

    private function plus(?Grants $grants, User $user, Uuid $eventId): ?Grants
    {
        $added = $this->added[$eventId->toRfc4122()][$user->getId()->toRfc4122()] ?? [];

        return null === $grants || [] === $added ? $grants : $grants->alsoHolding(Vec\map($added, Permission::from(...)));
    }
}
