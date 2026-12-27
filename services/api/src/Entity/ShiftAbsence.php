<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A person told the organiser from their own link that they can't make one of their shifts (sc-112434). They stay on the shift; only Coverage counts them out, and the mark goes with their place. */
#[ORM\Entity]
#[ORM\Table(name: 'shift_absences')]
#[ORM\UniqueConstraint(name: 'uniq_shift_absence', columns: ['shift_id', 'staff_member_id'])]
class ShiftAbsence
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: StaffShift::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private StaffShift $shift;

    #[ORM\ManyToOne(targetEntity: StaffMember::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private StaffMember $staffMember;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $markedAt;

    public function __construct(StaffShift $shift, StaffMember $staffMember, DateTimeImmutable $markedAt)
    {
        $this->id = Uuid::v7();
        $this->shift = $shift;
        $this->staffMember = $staffMember;
        $this->markedAt = $markedAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getShift(): StaffShift
    {
        return $this->shift;
    }

    public function getStaffMember(): StaffMember
    {
        return $this->staffMember;
    }

    public function getMarkedAt(): DateTimeImmutable
    {
        return $this->markedAt;
    }
}
