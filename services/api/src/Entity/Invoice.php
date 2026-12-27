<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\BillingInterval;
use App\Enum\InvoiceStatus;
use App\Enum\Plan;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** An invoice the provider issued, as its webhooks last described it (sc-3940). The provider's PDF is the invoice; this is what the list shows of it. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'invoices')]
#[ORM\Index(name: 'invoices_account_issued', columns: ['billing_account_id', 'issued_at'])]
#[ORM\Index(name: 'invoices_subscription', columns: ['subscription_ref'])]
class Invoice
{
    use Timestampable;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: BillingAccount::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private BillingAccount $billingAccount;

    #[ORM\Column(type: Types::STRING, length: 255, unique: true)]
    private string $providerRef;

    /** The organisation whose subscription it bills, which may since have left the account (sc-3944); null for a pack or a contract. */
    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Organisation $organisation = null;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $number;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $issuedAt;

    /** What for names it by the first that fits: a contract (sc-613), a plan, a credits pack (sc-3932), else the provider's item name; one is set. */
    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $contract = false;

    #[ORM\Column(type: Types::STRING, length: 20, nullable: true, enumType: Plan::class)]
    private ?Plan $plan = null;

    #[ORM\Column(type: Types::STRING, length: 10, nullable: true, enumType: BillingInterval::class)]
    private ?BillingInterval $billingInterval = null;

    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $credits = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $itemName = null;

    /** With tax, in the currency's ISO 4217 minor unit. */
    #[ORM\Column(type: Types::BIGINT)]
    private int $total;

    /** ISO 4217. */
    #[ORM\Column(type: Types::STRING, length: 3)]
    private string $currency;

    /** What Paddle has refunded of it, in the same minor unit, read from its adjusted total (sc-147456). */
    #[ORM\Column(type: Types::BIGINT, options: ['default' => 0])]
    private int $refunded = 0;

    /** Null for an unlisted invoice (sc-118532). */
    #[ORM\Column(type: Types::STRING, length: 10, nullable: true, enumType: InvoiceStatus::class)]
    private ?InvoiceStatus $status;

    /** The card subscription it pays for and the stretch it pays for (Transactions, `subscription_id`, `billing_period`), so a contract's term starting refunds what it covers (sc-170199). */
    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $subscriptionRef = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $periodStartsAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $periodEndsAt = null;

    /** When its payment was captured, null until the provider says so (sc-202823). */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $paidAt = null;

    /** Why the provider made it (Transactions, `origin`), so a renewal is told from a purchase; null when it was never said. */
    #[ORM\Column(type: Types::STRING, length: 40, nullable: true)]
    private ?string $origin = null;

    /** ISO 3166-1 alpha-2 and an IANA zone, as they were at the purchase: a last day to cancel is counted by them even after either changes. */
    #[ORM\Column(type: Types::STRING, length: 2, nullable: true)]
    private ?string $purchaseCountry = null;

    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $purchaseZone = null;

    /**
     * What the cancellation route's end was worked out from, once it has ended (sc-201662). JSON and not JSONB, whose key order would differ from what is compared.
     *
     * @var ?array<string, mixed>
     */
    #[ORM\Column(type: Types::JSON, nullable: true)]
    private ?array $cancellationWindow = null;

    /** When the provider last changed it, so an event that arrives late changes nothing. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $providerUpdatedAt;

    public function __construct(
        BillingAccount $billingAccount,
        string $providerRef,
        string $number,
        DateTimeImmutable $issuedAt,
        int $total,
        string $currency,
        InvoiceStatus $status,
        DateTimeImmutable $providerUpdatedAt,
    ) {
        $this->id = Uuid::v7();
        $this->billingAccount = $billingAccount;
        $this->providerRef = $providerRef;
        $this->number = $number;
        $this->issuedAt = $issuedAt;
        $this->total = $total;
        $this->currency = $currency;
        $this->status = $status;
        $this->providerUpdatedAt = $providerUpdatedAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getBillingAccount(): BillingAccount
    {
        return $this->billingAccount;
    }

    public function getOrganisation(): ?Organisation
    {
        return $this->organisation;
    }

    public function forOrganisation(Organisation $organisation): void
    {
        $this->organisation = $organisation;
    }

    public function getProviderRef(): string
    {
        return $this->providerRef;
    }

    public function getNumber(): string
    {
        return $this->number;
    }

    public function setNumber(string $number): void
    {
        $this->number = $number;
    }

    public function getIssuedAt(): DateTimeImmutable
    {
        return $this->issuedAt;
    }

    public function setIssuedAt(DateTimeImmutable $issuedAt): void
    {
        $this->issuedAt = $issuedAt;
    }

    public function getPlan(): ?Plan
    {
        return $this->plan;
    }

    public function getBillingInterval(): ?BillingInterval
    {
        return $this->billingInterval;
    }

    public function isContract(): bool
    {
        return $this->contract;
    }

    public function getCredits(): ?int
    {
        return $this->credits;
    }

    public function getItemName(): ?string
    {
        return $this->itemName;
    }

    public function setWhatFor(bool $contract, ?Plan $plan, ?BillingInterval $billingInterval, ?int $credits, ?string $itemName): void
    {
        $this->contract = $contract;
        $this->plan = $plan;
        $this->billingInterval = $billingInterval;
        $this->credits = $credits;
        $this->itemName = $itemName;
    }

    public function getTotal(): int
    {
        return $this->total;
    }

    public function setTotal(int $total): void
    {
        $this->total = $total;
    }

    public function getCurrency(): string
    {
        return $this->currency;
    }

    public function setCurrency(string $currency): void
    {
        $this->currency = $currency;
    }

    public function getRefunded(): int
    {
        return $this->refunded;
    }

    public function setRefunded(int $refunded): void
    {
        $this->refunded = $refunded;
    }

    public function getStatus(): ?InvoiceStatus
    {
        return $this->status;
    }

    public function setStatus(?InvoiceStatus $status): void
    {
        $this->status = $status;
    }

    public function getSubscriptionRef(): ?string
    {
        return $this->subscriptionRef;
    }

    public function getPeriodStartsAt(): ?DateTimeImmutable
    {
        return $this->periodStartsAt;
    }

    public function getPeriodEndsAt(): ?DateTimeImmutable
    {
        return $this->periodEndsAt;
    }

    public function paysFor(?string $subscriptionRef, ?DateTimeImmutable $startsAt, ?DateTimeImmutable $endsAt): void
    {
        $this->subscriptionRef = $subscriptionRef;
        $this->periodStartsAt = $startsAt;
        $this->periodEndsAt = $endsAt;
    }

    public function getPaidAt(): ?DateTimeImmutable
    {
        return $this->paidAt;
    }

    public function setPaidAt(?DateTimeImmutable $paidAt): void
    {
        $this->paidAt = $paidAt;
    }

    public function getOrigin(): ?string
    {
        return $this->origin;
    }

    public function setOrigin(?string $origin): void
    {
        $this->origin = $origin;
    }

    public function getPurchaseCountry(): ?string
    {
        return $this->purchaseCountry;
    }

    public function getPurchaseZone(): ?string
    {
        return $this->purchaseZone;
    }

    public function setPurchasedIn(?string $country, ?string $zone): void
    {
        $this->purchaseCountry = $country;
        $this->purchaseZone = $zone;
    }

    /** @return ?array<string, mixed> */
    public function getCancellationWindow(): ?array
    {
        return $this->cancellationWindow;
    }

    /** @param ?array<string, mixed> $cancellationWindow */
    public function setCancellationWindow(?array $cancellationWindow): void
    {
        $this->cancellationWindow = $cancellationWindow;
    }

    public function getProviderUpdatedAt(): DateTimeImmutable
    {
        return $this->providerUpdatedAt;
    }

    public function setProviderUpdatedAt(DateTimeImmutable $providerUpdatedAt): void
    {
        $this->providerUpdatedAt = $providerUpdatedAt;
    }
}
