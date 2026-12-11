<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\PaymentTerms;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** One term of an organisation's Enterprise contract, as staff set it up; its invoice is the provider's (sc-613). A renewal is a new row. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'contracts')]
#[ORM\Index(name: 'idx_contract_organisation', columns: ['organisation_id', 'starts_on'])]
#[ORM\UniqueConstraint(name: 'uniq_contract_save_key', columns: ['agent_id', 'save_key'])]
class Contract
{
    use Timestampable;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    #[ORM\ManyToOne(targetEntity: BillingAccount::class)]
    #[ORM\JoinColumn(nullable: false)]
    private BillingAccount $billingAccount;

    #[ORM\ManyToOne(targetEntity: CatalogueVersion::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'RESTRICT')]
    private CatalogueVersion $catalogueVersion;

    /** The term's first and last days, in the organisation's time zone. */
    #[ORM\Column(type: Types::DATE_IMMUTABLE)]
    private DateTimeImmutable $startsOn;

    #[ORM\Column(type: Types::DATE_IMMUTABLE)]
    private DateTimeImmutable $endsOn;

    /** For the term, before any discount, in the currency's minor unit. */
    #[ORM\Column(type: Types::BIGINT)]
    private int $price;

    #[ORM\Column(type: Types::STRING, length: 3)]
    private string $currency;

    /** Hundredths of a percent: 1250 is 12.5% off. */
    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $discountBasisPoints;

    #[ORM\Column(type: Types::STRING, length: 2000, nullable: true)]
    private ?string $discountReason;

    #[ORM\Column(type: Types::STRING, length: 10, enumType: PaymentTerms::class)]
    private PaymentTerms $paymentTerms;

    #[ORM\Column(type: Types::STRING, length: 1000, nullable: true)]
    private ?string $purchaseOrder;

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
    private array $billingContacts;

    #[ORM\Column(type: 'uuid')]
    private Uuid $agentId;

    #[ORM\Column(type: Types::STRING, length: 255)]
    private string $agentName;

    #[ORM\Column(type: Types::STRING, length: 2000)]
    private string $reason;

    public const int SAVE_KEY_MAXIMUM = 255;

    /** The save's Idempotency-Key (sc-121133): the same save sent again within a day answers as this one did. Null on a contract saved before keys. */
    #[ORM\Column(type: Types::STRING, length: self::SAVE_KEY_MAXIMUM, nullable: true)]
    private ?string $saveKey = null;

    /** The save's request, hashed, so the same key with different values is told apart from a save sent again. */
    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $saveFingerprint = null;

    /** When the subscription moved onto this term, null until its first day. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $startedAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $renewalRemindedAt = null;

    /** When the term's end was acted on: a renewal took over, or the organisation returned to Free. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $endedAt = null;

    /** @param list<string> $billingContacts */
    public function __construct(
        Organisation $organisation,
        BillingAccount $billingAccount,
        CatalogueVersion $catalogueVersion,
        DateTimeImmutable $startsOn,
        DateTimeImmutable $endsOn,
        int $price,
        string $currency,
        ?int $discountBasisPoints,
        ?string $discountReason,
        PaymentTerms $paymentTerms,
        ?string $purchaseOrder,
        array $billingContacts,
        Uuid $agentId,
        string $agentName,
        string $reason,
    ) {
        $this->id = Uuid::v7();
        $this->organisation = $organisation;
        $this->billingAccount = $billingAccount;
        $this->catalogueVersion = $catalogueVersion;
        $this->startsOn = $startsOn;
        $this->endsOn = $endsOn;
        $this->price = $price;
        $this->currency = $currency;
        $this->discountBasisPoints = $discountBasisPoints;
        $this->discountReason = $discountReason;
        $this->paymentTerms = $paymentTerms;
        $this->purchaseOrder = $purchaseOrder;
        $this->billingContacts = $billingContacts;
        $this->agentId = $agentId;
        $this->agentName = $agentName;
        $this->reason = $reason;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getBillingAccount(): BillingAccount
    {
        return $this->billingAccount;
    }

    public function getCatalogueVersion(): CatalogueVersion
    {
        return $this->catalogueVersion;
    }

    public function getStartsOn(): DateTimeImmutable
    {
        return $this->startsOn;
    }

    public function getEndsOn(): DateTimeImmutable
    {
        return $this->endsOn;
    }

    public function getPrice(): int
    {
        return $this->price;
    }

    public function getCurrency(): string
    {
        return $this->currency;
    }

    public function getDiscountBasisPoints(): ?int
    {
        return $this->discountBasisPoints;
    }

    public function getDiscountReason(): ?string
    {
        return $this->discountReason;
    }

    public function getPaymentTerms(): PaymentTerms
    {
        return $this->paymentTerms;
    }

    public function getPurchaseOrder(): ?string
    {
        return $this->purchaseOrder;
    }

    /** @return list<string> */
    public function getBillingContacts(): array
    {
        return $this->billingContacts;
    }

    public function getAgentId(): Uuid
    {
        return $this->agentId;
    }

    public function getAgentName(): string
    {
        return $this->agentName;
    }

    public function getReason(): string
    {
        return $this->reason;
    }

    public function getStartedAt(): ?DateTimeImmutable
    {
        return $this->startedAt;
    }

    public function getSaveKey(): ?string
    {
        return $this->saveKey;
    }

    public function setSaveKey(?string $saveKey): void
    {
        $this->saveKey = $saveKey;
    }

    public function getSaveFingerprint(): ?string
    {
        return $this->saveFingerprint;
    }

    public function setSaveFingerprint(?string $saveFingerprint): void
    {
        $this->saveFingerprint = $saveFingerprint;
    }

    public function setStartedAt(DateTimeImmutable $startedAt): void
    {
        $this->startedAt = $startedAt;
    }

    public function getRenewalRemindedAt(): ?DateTimeImmutable
    {
        return $this->renewalRemindedAt;
    }

    public function setRenewalRemindedAt(DateTimeImmutable $renewalRemindedAt): void
    {
        $this->renewalRemindedAt = $renewalRemindedAt;
    }

    public function getEndedAt(): ?DateTimeImmutable
    {
        return $this->endedAt;
    }

    public function setEndedAt(DateTimeImmutable $endedAt): void
    {
        $this->endedAt = $endedAt;
    }
}
