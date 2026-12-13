<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\EnquiryLostReason;
use App\Enum\EnquiryReach;
use App\Enum\EnquirySource;
use App\Enum\EnquiryStatus;
use App\Enum\EventType;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A client's call about an event they might hold, taken by a planner and handled by whoever it is assigned to (sc-31226). Never an event: nothing on Events reads it. */
#[ORM\Entity]
#[ORM\Table(name: 'enquiries')]
#[ORM\Index(name: 'idx_enquiry_organisation_status', columns: ['organisation_id', 'status'])]
#[ORM\Index(name: 'idx_enquiry_assigned_to', columns: ['assigned_to_id'])]
class Enquiry
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    /** 100 visible characters (VisibleText); null once erased (sc-31235). */
    #[ORM\Column(type: Types::STRING, length: 400, nullable: true)]
    private ?string $clientName;

    /** E.164. */
    #[ORM\Column(type: Types::STRING, length: 20, nullable: true)]
    private ?string $phone = null;

    #[ORM\Column(type: Types::STRING, length: 2, nullable: true)]
    private ?string $phoneCountryCode = null;

    #[ORM\Column(type: Types::STRING, length: 254, nullable: true)]
    private ?string $email = null;

    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: EnquiryReach::class)]
    private ?EnquiryReach $bestWay = null;

    #[ORM\Column(type: Types::STRING, length: 20, nullable: true, enumType: EventType::class)]
    private ?EventType $eventType = null;

    #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $date = null;

    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $guests = null;

    #[ORM\Column(name: 'place', type: Types::STRING, length: 800, nullable: true)]
    private ?string $where = null;

    /** In the currency's ISO 4217 minor unit. */
    #[ORM\Column(type: Types::BIGINT, nullable: true)]
    private ?string $budgetMinor = null;

    #[ORM\Column(type: Types::STRING, length: 3, nullable: true)]
    private ?string $budgetCurrency = null;

    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: EnquirySource::class)]
    private ?EnquirySource $foundVia = null;

    #[ORM\ManyToOne(targetEntity: Membership::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Membership $assignedTo = null;

    #[ORM\Column(type: Types::STRING, length: 8, enumType: EnquiryStatus::class)]
    private EnquiryStatus $status = EnquiryStatus::Open;

    #[ORM\Column(type: Types::STRING, length: 24, nullable: true, enumType: EnquiryLostReason::class)]
    private ?EnquiryLostReason $lostReason = null;

    #[ORM\Column(type: Types::STRING, length: 800, nullable: true)]
    private ?string $lostLine = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $createdBy;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $createdAt;

    /** Moved by any change to it or to its notes: what the list sorts and says by. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $changedAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $closedAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $erasedAt = null;

    /** The event it became (sc-31232): set while it is Won, and cleared when that event is deleted. */
    #[ORM\OneToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Event $event = null;

    /** When the event it became was deleted, which sent it back to Open; cleared once it is Won or Lost again. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $eventDeletedAt = null;

    /** The start of its latest consultation not cancelled: erasure waits 12 months from it as from a change (sc-31228). */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $lastConsultationAt = null;

    public function __construct(Organisation $organisation, string $clientName, User $createdBy, DateTimeImmutable $at)
    {
        $this->id = Uuid::v7();
        $this->organisation = $organisation;
        $this->clientName = $clientName;
        $this->createdBy = $createdBy;
        $this->createdAt = $at;
        $this->changedAt = $at;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getClientName(): ?string
    {
        return $this->clientName;
    }

    public function setClientName(string $clientName): void
    {
        $this->clientName = $clientName;
    }

    public function getPhone(): ?string
    {
        return $this->phone;
    }

    public function getPhoneCountryCode(): ?string
    {
        return $this->phoneCountryCode;
    }

    public function setPhone(?string $phone, ?string $countryCode): void
    {
        $this->phone = $phone;
        $this->phoneCountryCode = null === $phone ? null : $countryCode;
    }

    public function getEmail(): ?string
    {
        return $this->email;
    }

    public function setEmail(?string $email): void
    {
        $this->email = $email;
    }

    public function getBestWay(): ?EnquiryReach
    {
        return $this->bestWay;
    }

    public function setBestWay(?EnquiryReach $bestWay): void
    {
        $this->bestWay = $bestWay;
    }

    public function getEventType(): ?EventType
    {
        return $this->eventType;
    }

    public function setEventType(?EventType $eventType): void
    {
        $this->eventType = $eventType;
    }

    public function getDate(): ?DateTimeImmutable
    {
        return $this->date;
    }

    public function setDate(?DateTimeImmutable $date): void
    {
        $this->date = $date;
    }

    public function getGuests(): ?int
    {
        return $this->guests;
    }

    public function setGuests(?int $guests): void
    {
        $this->guests = $guests;
    }

    public function getWhere(): ?string
    {
        return $this->where;
    }

    public function setWhere(?string $where): void
    {
        $this->where = $where;
    }

    public function getBudgetMinor(): ?int
    {
        return null === $this->budgetMinor ? null : (int) $this->budgetMinor;
    }

    public function getBudgetCurrency(): ?string
    {
        return $this->budgetCurrency;
    }

    public function setBudget(?int $minor, ?string $currency): void
    {
        $this->budgetMinor = null === $minor ? null : (string) $minor;
        $this->budgetCurrency = null === $minor ? null : $currency;
    }

    public function getFoundVia(): ?EnquirySource
    {
        return $this->foundVia;
    }

    public function setFoundVia(?EnquirySource $foundVia): void
    {
        $this->foundVia = $foundVia;
    }

    public function getAssignedTo(): ?Membership
    {
        return $this->assignedTo;
    }

    public function setAssignedTo(?Membership $assignedTo): void
    {
        $this->assignedTo = $assignedTo;
    }

    public function getStatus(): EnquiryStatus
    {
        return $this->status;
    }

    public function setStatus(EnquiryStatus $status): void
    {
        $this->status = $status;
    }

    public function getLostReason(): ?EnquiryLostReason
    {
        return $this->lostReason;
    }

    public function getLostLine(): ?string
    {
        return $this->lostLine;
    }

    public function setLost(?EnquiryLostReason $reason, ?string $line): void
    {
        $this->lostReason = $reason;
        $this->lostLine = null === $reason ? null : $line;
    }

    public function getClosedAt(): ?DateTimeImmutable
    {
        return $this->closedAt;
    }

    public function setClosedAt(?DateTimeImmutable $closedAt): void
    {
        $this->closedAt = $closedAt;
    }

    public function getEvent(): ?Event
    {
        return $this->event;
    }

    public function setEvent(?Event $event): void
    {
        $this->event = $event;
    }

    public function getEventDeletedAt(): ?DateTimeImmutable
    {
        return $this->eventDeletedAt;
    }

    public function setEventDeletedAt(?DateTimeImmutable $eventDeletedAt): void
    {
        $this->eventDeletedAt = $eventDeletedAt;
    }

    public function getErasedAt(): ?DateTimeImmutable
    {
        return $this->erasedAt;
    }

    /** Keeps what the counts read and drops who the client is and what was said (sc-31235): the date keeps its month and year, the lost reason its option. Its notes are the caller's to remove. */
    public function erase(DateTimeImmutable $at): void
    {
        $this->clientName = null;
        $this->phone = null;
        $this->phoneCountryCode = null;
        $this->email = null;
        $this->bestWay = null;
        $this->where = null;
        $this->lostLine = null;
        $this->date = $this->date?->modify('first day of this month');

        if (EnquiryStatus::Open === $this->status) {
            $this->status = EnquiryStatus::Lost;
            $this->closedAt = $at;
        }

        $this->erasedAt = $at;
        $this->changedAt = $at;
    }

    public function getCreatedBy(): ?User
    {
        return $this->createdBy;
    }

    public function getCreatedAt(): DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getChangedAt(): DateTimeImmutable
    {
        return $this->changedAt;
    }

    public function setChangedAt(DateTimeImmutable $changedAt): void
    {
        $this->changedAt = $changedAt;
    }

    public function getLastConsultationAt(): ?DateTimeImmutable
    {
        return $this->lastConsultationAt;
    }

    public function setLastConsultationAt(?DateTimeImmutable $lastConsultationAt): void
    {
        $this->lastConsultationAt = $lastConsultationAt;
    }
}
