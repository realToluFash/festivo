<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** What an ended month of included credits keeps for one hold still outstanding: it pays for that hold and no other, and what the hold gives back is the month's again, not the balance's (sc-222309). */
#[ORM\Entity]
#[ORM\Table(name: 'included_credit_holds')]
#[ORM\Index(name: 'idx_included_credit_hold_grant', columns: ['included_credit_grant_id'])]
class IncludedCreditHold
{
    public function __construct(
        #[ORM\Id]
        #[ORM\ManyToOne(targetEntity: UsageReservation::class)]
        #[ORM\JoinColumn(name: 'reservation_id', nullable: false, onDelete: 'CASCADE')]
        private UsageReservation $reservation,
        #[ORM\Id]
        #[ORM\ManyToOne(targetEntity: IncludedCreditGrant::class)]
        #[ORM\JoinColumn(name: 'included_credit_grant_id', nullable: false, onDelete: 'CASCADE')]
        private IncludedCreditGrant $grant,
        #[ORM\Column(type: Types::INTEGER)]
        private int $credits,
    ) {
    }

    public function getReservation(): UsageReservation
    {
        return $this->reservation;
    }

    public function getGrant(): IncludedCreditGrant
    {
        return $this->grant;
    }

    public function getCredits(): int
    {
        return $this->credits;
    }
}
