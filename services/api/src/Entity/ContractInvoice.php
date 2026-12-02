<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\ContractInvoiceStatus;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** The provider's invoice for a contract's term: it numbers, taxes and collects it, and its webhooks move the status here (sc-613). */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'contract_invoices')]
#[ORM\UniqueConstraint(name: 'uniq_contract_invoice_provider_ref', columns: ['provider_ref'])]
#[ORM\Index(name: 'idx_contract_invoice_contract', columns: ['contract_id'])]
class ContractInvoice
{
    use Timestampable;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Contract::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Contract $contract;

    #[ORM\Column(type: Types::STRING, length: 255)]
    private string $providerRef;

    /** In the currency's minor unit, tax included, as the provider worked it out. */
    #[ORM\Column(type: Types::BIGINT)]
    private int $total;

    /** What is still owed, as the provider last reported it. */
    #[ORM\Column(type: Types::BIGINT)]
    private int $owed;

    #[ORM\Column(type: Types::STRING, length: 3)]
    private string $currency;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $issuedAt;

    /** The day payment is due, in the organisation's time zone. */
    #[ORM\Column(type: Types::DATE_IMMUTABLE)]
    private DateTimeImmutable $dueOn;

    #[ORM\Column(type: Types::STRING, length: 20, enumType: ContractInvoiceStatus::class)]
    private ContractInvoiceStatus $status;

    /** The provider's time for the event it was last set from: an older event never overwrites it. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $providerUpdatedAt = null;

    /** The day, counted from the due date, of the last email about it that went: 0 for due today. */
    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $emailedOnDay = null;

    public function __construct(
        Contract $contract,
        string $providerRef,
        int $total,
        string $currency,
        DateTimeImmutable $issuedAt,
        DateTimeImmutable $dueOn,
    ) {
        $this->id = Uuid::v7();
        $this->contract = $contract;
        $this->providerRef = $providerRef;
        $this->total = $total;
        $this->owed = $total;
        $this->currency = $currency;
        $this->issuedAt = $issuedAt;
        $this->dueOn = $dueOn;
        $this->status = ContractInvoiceStatus::Due;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getContract(): Contract
    {
        return $this->contract;
    }

    public function getProviderRef(): string
    {
        return $this->providerRef;
    }

    public function getTotal(): int
    {
        return $this->total;
    }

    public function getOwed(): int
    {
        return $this->owed;
    }

    public function setOwed(int $owed): void
    {
        $this->owed = $owed;
    }

    public function getCurrency(): string
    {
        return $this->currency;
    }

    public function getIssuedAt(): DateTimeImmutable
    {
        return $this->issuedAt;
    }

    public function getDueOn(): DateTimeImmutable
    {
        return $this->dueOn;
    }

    public function getStatus(): ContractInvoiceStatus
    {
        return $this->status;
    }

    public function setStatus(ContractInvoiceStatus $status): void
    {
        $this->status = $status;
    }

    public function getProviderUpdatedAt(): ?DateTimeImmutable
    {
        return $this->providerUpdatedAt;
    }

    public function setProviderUpdatedAt(DateTimeImmutable $at): void
    {
        $this->providerUpdatedAt = $at;
    }

    public function getEmailedOnDay(): ?int
    {
        return $this->emailedOnDay;
    }

    public function setEmailedOnDay(int $day): void
    {
        $this->emailedOnDay = $day;
    }
}
