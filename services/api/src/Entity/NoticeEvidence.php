<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\NoticeEvidenceKind;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** Written evidence of the cancellation notice a buyer was owed for one payment, with or without a cancellation (sc-202823). An entry is never changed: another one corrects it. */
#[ORM\Entity]
#[ORM\Table(name: 'notice_evidence')]
#[ORM\Index(name: 'idx_notice_evidence_invoice', columns: ['organisation_id', 'invoice_id', 'entered_at'])]
#[ORM\UniqueConstraint(name: 'uniq_notice_evidence_corrects', columns: ['corrects_id'])]
class NoticeEvidence
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    public function __construct(
        #[ORM\ManyToOne(targetEntity: Organisation::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Organisation $organisation,
        #[ORM\ManyToOne(targetEntity: Invoice::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Invoice $invoice,
        #[ORM\Column(type: Types::STRING, length: 20, enumType: NoticeEvidenceKind::class)]
        private NoticeEvidenceKind $kind,
        /** The day a late notice was received, or the later last day the buyer was given. */
        #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
        private ?DateTimeImmutable $onDay,
        #[ORM\Column(type: Types::TEXT)]
        private string $source,
        #[ORM\Column(type: Types::DATE_IMMUTABLE)]
        private DateTimeImmutable $dated,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private DateTimeImmutable $enteredAt,
        #[ORM\Column(type: Types::STRING, length: 255)]
        private string $agentName,
        #[ORM\OneToOne(targetEntity: self::class)]
        #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
        private ?NoticeEvidence $corrects = null,
        #[ORM\Column(type: Types::TEXT, nullable: true)]
        private ?string $wrongBecause = null,
    ) {
        $this->id = Uuid::v7();
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getInvoice(): Invoice
    {
        return $this->invoice;
    }

    public function getKind(): NoticeEvidenceKind
    {
        return $this->kind;
    }

    public function getOnDay(): ?DateTimeImmutable
    {
        return $this->onDay;
    }

    public function getSource(): string
    {
        return $this->source;
    }

    public function getDated(): DateTimeImmutable
    {
        return $this->dated;
    }

    public function getEnteredAt(): DateTimeImmutable
    {
        return $this->enteredAt;
    }

    public function getAgentName(): string
    {
        return $this->agentName;
    }

    public function getCorrects(): ?self
    {
        return $this->corrects;
    }

    public function getWrongBecause(): ?string
    {
        return $this->wrongBecause;
    }
}
