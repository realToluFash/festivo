<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\BillingInterval;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** An organisation's current subscription, one per organisation; what it was before is its `SubscriptionChange` history (sc-3927). */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'subscriptions')]
#[ORM\UniqueConstraint(name: 'uniq_subscription_organisation', columns: ['organisation_id'])]
#[ORM\Index(name: 'idx_subscription_billing_account', columns: ['billing_account_id'])]
class Subscription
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

    #[ORM\Column(type: Types::STRING, length: 20, enumType: Plan::class)]
    private Plan $plan;

    /** The plans version it was sold on, whose terms it keeps until staff move it (sc-3928). */
    #[ORM\ManyToOne(targetEntity: CatalogueVersion::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'RESTRICT')]
    private CatalogueVersion $catalogueVersion;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $periodStart;

    /** Null runs on with no end, as Free does. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $periodEnd = null;

    /** How often the provider bills it; null for what no provider bills, Free or a contract (sc-3934). */
    #[ORM\Column(type: Types::STRING, length: 10, nullable: true, enumType: BillingInterval::class)]
    private ?BillingInterval $billingInterval = null;

    /** The plan it moves to at `scheduledAt`, while a downgrade or a cancellation waits for the period's end (sc-3935). */
    #[ORM\Column(type: Types::STRING, length: 20, nullable: true, enumType: Plan::class)]
    private ?Plan $scheduledPlan = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $scheduledAt = null;

    /** When Talk to us last sent Soirely a request, which it does once in 24 hours (sc-3935). */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $enquirySentAt = null;

    /** When an admin's Ask an owner about Enterprise last emailed the owners, which it does once in 24 hours (sc-72241). */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $enterpriseAskSentAt = null;

    #[ORM\Column(type: Types::STRING, length: 20, enumType: SubscriptionStatus::class)]
    private SubscriptionStatus $status;

    /** When the renewal first failed, kept through read-only; null while it is paid (sc-3937). */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $pastDueSince = null;

    /** The provider's next try while past due, null when it gives none. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $retryAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $readOnlySince = null;

    /** When the subscription last changed status, by whichever word moved it: a payment moves it without the provider's time. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $statusChangedAt = null;

    #[ORM\Column(type: Types::STRING, length: 20, enumType: SubscriptionSource::class)]
    private SubscriptionSource $source;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $externalRef = null;

    /** The provider's time for the event it was last set from: an older event never overwrites it (sc-3933). */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $providerUpdatedAt = null;

    /** @var ?array{country: string, currency: string, month: int<0, max>, year: int<0, max>} */
    #[ORM\Column(type: Types::JSON, nullable: true)]
    private ?array $purchasedPrice = null;

    /** @var ?array<string, mixed> read through `UnconfirmedPurchase`; the plan stays Free while it is set (sc-220799) */
    #[ORM\Column(type: Types::JSON, nullable: true)]
    private ?array $unconfirmedPurchase = null;

    public function __construct(
        Organisation $organisation,
        BillingAccount $billingAccount,
        Plan $plan,
        CatalogueVersion $catalogueVersion,
        SubscriptionStatus $status,
        SubscriptionSource $source,
        DateTimeImmutable $periodStart,
    ) {
        $this->id = Uuid::v7();
        $this->organisation = $organisation;
        $this->billingAccount = $billingAccount;
        $this->plan = $plan;
        $this->catalogueVersion = $catalogueVersion;
        $this->status = $status;
        $this->source = $source;
        $this->periodStart = $periodStart;
    }

    /** @return ?array{country: string, currency: string, month: int<0, max>, year: int<0, max>} */
    public function getPurchasedPrice(): ?array
    {
        return $this->purchasedPrice;
    }

    /** @param ?array{country: string, currency: string, month: int<0, max>, year: int<0, max>} $purchasedPrice */
    public function setPurchasedPrice(?array $purchasedPrice): void
    {
        $this->purchasedPrice = $purchasedPrice;
    }

    /** @return ?array<string, mixed> */
    public function getUnconfirmedPurchase(): ?array
    {
        return $this->unconfirmedPurchase;
    }

    /**
     * Only `SubscriptionChanger` calls this.
     *
     * @param ?array<string, mixed> $unconfirmedPurchase
     */
    public function setUnconfirmedPurchase(?array $unconfirmedPurchase): void
    {
        $this->unconfirmedPurchase = $unconfirmedPurchase;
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

    /** Only `SubscriptionChanger` calls this, so the move is recorded in the history (sc-3944). */
    public function payBy(BillingAccount $billingAccount): void
    {
        $this->billingAccount = $billingAccount;
    }

    public function getPlan(): Plan
    {
        return $this->plan;
    }

    /** Only `SubscriptionChanger` calls this, so the change is recorded in the history. */
    public function changePlan(Plan $plan, SubscriptionSource $source): void
    {
        $this->plan = $plan;
        $this->source = $source;
    }

    public function getCatalogueVersion(): CatalogueVersion
    {
        return $this->catalogueVersion;
    }

    /** Only `SubscriptionChanger` calls this, so the move is recorded in the history. */
    public function setCatalogueVersion(CatalogueVersion $catalogueVersion): void
    {
        $this->catalogueVersion = $catalogueVersion;
    }

    public function getPeriodStart(): DateTimeImmutable
    {
        return $this->periodStart;
    }

    /** Only `SubscriptionChanger` calls this, so the move is recorded in the history. */
    public function startPeriodAt(DateTimeImmutable $periodStart): void
    {
        $this->periodStart = $periodStart;
    }

    public function getPeriodEnd(): ?DateTimeImmutable
    {
        return $this->periodEnd;
    }

    public function getBillingInterval(): ?BillingInterval
    {
        return $this->billingInterval;
    }

    /** Only `SubscriptionChanger` calls this, so the change is recorded in the history. */
    public function changeBillingInterval(?BillingInterval $billingInterval): void
    {
        $this->billingInterval = $billingInterval;
    }

    public function getScheduledPlan(): ?Plan
    {
        return $this->scheduledPlan;
    }

    public function getScheduledAt(): ?DateTimeImmutable
    {
        return $this->scheduledAt;
    }

    /** Only `SubscriptionChanger` calls this, so the change is recorded in the history. */
    public function scheduleChange(?Plan $plan, ?DateTimeImmutable $at): void
    {
        $this->scheduledPlan = $plan;
        $this->scheduledAt = $at;
    }

    public function getEnquirySentAt(): ?DateTimeImmutable
    {
        return $this->enquirySentAt;
    }

    public function setEnquirySentAt(DateTimeImmutable $at): void
    {
        $this->enquirySentAt = $at;
    }

    public function getEnterpriseAskSentAt(): ?DateTimeImmutable
    {
        return $this->enterpriseAskSentAt;
    }

    public function setEnterpriseAskSentAt(DateTimeImmutable $at): void
    {
        $this->enterpriseAskSentAt = $at;
    }

    public function getStatus(): SubscriptionStatus
    {
        return $this->status;
    }

    public function getSource(): SubscriptionSource
    {
        return $this->source;
    }

    public function getExternalRef(): ?string
    {
        return $this->externalRef;
    }

    /** Only `SubscriptionChanger` calls this. */
    public function linkToProvider(SubscriptionSource $source, ?string $externalRef): void
    {
        $this->source = $source;
        $this->externalRef = $externalRef;
    }

    /** Only `SubscriptionChanger` calls this. A renewal never moves the period start (sc-3929): only a change billed from a new date does. */
    public function changePeriod(?DateTimeImmutable $periodEnd): void
    {
        $this->periodEnd = $periodEnd;
    }

    /** Only `SubscriptionChanger` calls this, so the change is recorded in the history. */
    public function changeStatus(SubscriptionStatus $status, DateTimeImmutable $at): void
    {
        $this->status = $status;
        $this->statusChangedAt = $at;

        if (SubscriptionStatus::PastDue === $status || SubscriptionStatus::ReadOnly === $status) {
            $this->pastDueSince ??= $at;
        } else {
            $this->pastDueSince = null;
            $this->retryAt = null;
        }

        $this->readOnlySince = SubscriptionStatus::ReadOnly === $status ? $this->readOnlySince ?? $at : null;
    }

    /** Only `SubscriptionChanger` calls this. */
    public function retryAt(?DateTimeImmutable $retryAt): void
    {
        $this->retryAt = $retryAt;
    }

    public function getRetryAt(): ?DateTimeImmutable
    {
        return $this->retryAt;
    }

    public function getPastDueSince(): ?DateTimeImmutable
    {
        return $this->pastDueSince;
    }

    public function getStatusChangedAt(): ?DateTimeImmutable
    {
        return $this->statusChangedAt;
    }

    public function getReadOnlySince(): ?DateTimeImmutable
    {
        return $this->readOnlySince;
    }

    public function getProviderUpdatedAt(): ?DateTimeImmutable
    {
        return $this->providerUpdatedAt;
    }

    public function setProviderUpdatedAt(DateTimeImmutable $at): void
    {
        $this->providerUpdatedAt = $at;
    }
}
