<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use App\Domain\Organisation\Deletion\OrganisationHoldings;
use App\Domain\Organisation\Roles\RoleAssignment;
use App\Entity\Membership;
use App\Entity\User;
use App\Repository\MembershipRepository;
use Psl\Iter;
use Psl\Vec;

/** The organisations that would be left with nobody to run them: each needs a new owner, or deleting, before its only owner's account goes. */
final readonly class SoleOwnerships
{
    public function __construct(
        private MembershipRepository $membershipRepository,
        private RoleAssignment $roleAssignment,
        private OrganisationHoldings $organisationHoldings,
    ) {
    }

    /** @return list<Membership> */
    public function of(User $user): array
    {
        return Vec\sort_by(
            Vec\filter($this->membershipRepository->findAllFor($user), fn (Membership $membership): bool => $membership->isActive() && $this->roleAssignment->isLastOwner($membership)),
            static fn (Membership $membership): string => $membership->getOrganisation()->getName(),
        );
    }

    /** @return list<array{id: string, name: string, events: int, guests: int, members: int, canTransfer: bool}> */
    public function described(User $user): array
    {
        return Vec\map($this->of($user), function (Membership $membership): array {
            $organisation = $membership->getOrganisation();

            return [
                'id' => $organisation->getId()->toRfc4122(),
                'name' => $organisation->getName(),
                ...$this->organisationHoldings->of($organisation),
                'canTransfer' => Iter\any($this->membershipRepository->findActiveIn($organisation), static fn (Membership $other): bool => !$other->getId()->equals($membership->getId())),
            ];
        });
    }
}
