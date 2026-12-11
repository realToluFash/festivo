<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\StaffLinkStatus;
use App\Enum\StaffLinkTextState;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** One text of a person's own link (sc-77904), the source of its one delivery. A `briefing` text hands out their briefing too (sc-95657), and moves it to Sent as it goes. `before` is what the Link column read when the text moved it to Link sent, so a report that it never arrived puts that back. */
#[ORM\Entity]
#[ORM\Table(name: 'staff_link_texts')]
#[ORM\Index(name: 'idx_staff_link_texts_entry', columns: ['staff_member_id', 'queued_at'])]
class StaffLinkText
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: StaffMember::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private StaffMember $staffMember;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $sentBy;

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $briefing;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: StaffLinkTextState::class)]
    private StaffLinkTextState $state = StaffLinkTextState::Queued;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $queuedAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $settledAt = null;

    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: StaffLinkStatus::class)]
    private ?StaffLinkStatus $beforeStatus = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $beforeBy = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $beforeAt = null;

    public function __construct(StaffMember $staffMember, User $sentBy, DateTimeImmutable $queuedAt, bool $briefing = false)
    {
        $this->id = Uuid::v7();
        $this->briefing = $briefing;
        $this->staffMember = $staffMember;
        $this->sentBy = $sentBy;
        $this->queuedAt = $queuedAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getStaffMember(): StaffMember
    {
        return $this->staffMember;
    }

    public function getSentBy(): ?User
    {
        return $this->sentBy;
    }

    public function isBriefing(): bool
    {
        return $this->briefing;
    }

    public function getState(): StaffLinkTextState
    {
        return $this->state;
    }

    public function getQueuedAt(): DateTimeImmutable
    {
        return $this->queuedAt;
    }

    public function getSettledAt(): ?DateTimeImmutable
    {
        return $this->settledAt;
    }

    public function settled(StaffLinkTextState $state, DateTimeImmutable $at): void
    {
        $this->state = $state;
        $this->settledAt = $at;
    }

    public function movedFrom(StaffLinkStatus $status, ?User $by, ?DateTimeImmutable $at): void
    {
        $this->beforeStatus = $status;
        $this->beforeBy = $by;
        $this->beforeAt = $at;
    }

    public function getBeforeStatus(): ?StaffLinkStatus
    {
        return $this->beforeStatus;
    }

    public function getBeforeBy(): ?User
    {
        return $this->beforeBy;
    }

    public function getBeforeAt(): ?DateTimeImmutable
    {
        return $this->beforeAt;
    }
}
