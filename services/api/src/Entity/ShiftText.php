<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\ShiftTextState;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/**
 * One change notice texted to a person on the staff (sc-96965), from the moment it was handed to Twilio. `after` is what it told them, taken as it went, and becomes what they were last told only once Twilio reports it sent; `before` is what they had been told, put back when Twilio then reports it undelivered, so their next notice carries this change too. One that never went names why: no credits left, or the carrier's refusal.
 */
#[ORM\Entity]
#[ORM\Table(name: 'shift_texts')]
#[ORM\Index(name: 'idx_shift_texts_entry', columns: ['staff_member_id', 'created_at'])]
class ShiftText
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: StaffMember::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private StaffMember $staffMember;

    #[ORM\Column(type: 'uuid', unique: true)]
    private Uuid $deliveryId;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: ShiftTextState::class)]
    private ShiftTextState $state;

    /** `no_credits`, or an SmsFailureReason. */
    #[ORM\Column(type: Types::STRING, length: 32, nullable: true)]
    private ?string $reason = null;

    #[ORM\Column(type: Types::STRING, length: 16, nullable: true)]
    private ?string $code = null;

    /** @var ?array<string, mixed> */
    #[ORM\Column(type: Types::JSON, nullable: true)]
    private ?array $toldBefore;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $printBefore;

    /** @var ?array<string, mixed> */
    #[ORM\Column(type: Types::JSON, nullable: true)]
    private ?array $toldAfter;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $printAfter;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $createdAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $settledAt = null;

    /**
     * @param ?array<string, mixed> $toldBefore
     * @param ?array<string, mixed> $toldAfter
     */
    private function __construct(StaffMember $staffMember, Uuid $deliveryId, ShiftTextState $state, DateTimeImmutable $at, ?array $toldBefore = null, ?string $printBefore = null, ?array $toldAfter = null, ?string $printAfter = null)
    {
        $this->id = Uuid::v7();
        $this->staffMember = $staffMember;
        $this->deliveryId = $deliveryId;
        $this->state = $state;
        $this->createdAt = $at;
        $this->toldBefore = $toldBefore;
        $this->printBefore = $printBefore;
        $this->toldAfter = $toldAfter;
        $this->printAfter = $printAfter;
    }

    /**
     * @param ?array<string, mixed> $toldBefore
     * @param ?array<string, mixed> $toldAfter
     */
    public static function handedOver(StaffMember $staffMember, Uuid $deliveryId, DateTimeImmutable $at, ?array $toldBefore, ?string $printBefore, ?array $toldAfter, ?string $printAfter): self
    {
        return new self($staffMember, $deliveryId, ShiftTextState::HandedOver, $at, $toldBefore, $printBefore, $toldAfter, $printAfter);
    }

    public static function notSent(StaffMember $staffMember, Uuid $deliveryId, DateTimeImmutable $at, string $reason, ?string $code): self
    {
        $text = new self($staffMember, $deliveryId, ShiftTextState::NotDelivered, $at);
        $text->reason = $reason;
        $text->code = $code;
        $text->settledAt = $at;

        return $text;
    }

    public function getStaffMember(): StaffMember
    {
        return $this->staffMember;
    }

    public function getState(): ShiftTextState
    {
        return $this->state;
    }

    public function getReason(): ?string
    {
        return $this->reason;
    }

    public function getCode(): ?string
    {
        return $this->code;
    }

    /** @return ?array<string, mixed> */
    public function getToldBefore(): ?array
    {
        return $this->toldBefore;
    }

    public function getPrintBefore(): ?string
    {
        return $this->printBefore;
    }

    /** @return ?array<string, mixed> */
    public function getToldAfter(): ?array
    {
        return $this->toldAfter;
    }

    public function getPrintAfter(): ?string
    {
        return $this->printAfter;
    }

    public function getCreatedAt(): DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getSettledAt(): ?DateTimeImmutable
    {
        return $this->settledAt;
    }

    public function sent(DateTimeImmutable $at): void
    {
        $this->state = ShiftTextState::Sent;
        $this->settledAt = $at;
    }

    public function notDelivered(DateTimeImmutable $at, string $reason, ?string $code): void
    {
        $this->state = ShiftTextState::NotDelivered;
        $this->reason = $reason;
        $this->code = $code;
        $this->settledAt = $at;
    }
}
