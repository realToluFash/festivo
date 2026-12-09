<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Model;

use App\Entity\Enquiry;
use App\Entity\Membership;
use App\Entity\User;

/** Who is looking: an Owner or an Admin manages every enquiry in the organisation, a Member only those assigned to them (sc-31226). */
final readonly class EnquiryViewer
{
    public function __construct(
        public User $user,
        public Membership $membership,
        public bool $manages,
    ) {
    }

    public function sees(Enquiry $enquiry): bool
    {
        return $this->manages || $this->isAssigned($enquiry);
    }

    public function isAssigned(Enquiry $enquiry): bool
    {
        return $enquiry->getAssignedTo()?->getId()->equals($this->membership->getId()) ?? false;
    }
}
