<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk;

use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\MembershipStatus;
use App\Repository\MembershipRepository;

/** Whom an Ask an owner email goes to: each active owner with an address to send to. */
final readonly class OwnerAddresses
{
    public function __construct(
        private MembershipRepository $membershipRepository,
    ) {
    }

    /** @return list<array{User, string}> */
    public function of(Organisation $organisation): array
    {
        $recipients = [];

        foreach ($this->membershipRepository->findOwnersIn($organisation) as $owner) {
            $address = $owner->getUser()->getPrimaryEmailAddress()?->getAddress();

            if (MembershipStatus::Active === $owner->getStatus() && null !== $address) {
                $recipients[] = [$owner->getUser(), $address];
            }
        }

        return $recipients;
    }
}
