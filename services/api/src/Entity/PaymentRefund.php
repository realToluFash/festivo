<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\PaymentRefundStatus;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use LogicException;
use Symfony\Component\Uid\Uuid;

/** A refund support asked of a payment Paddle took (sc-147456). Soirely never moves the money: Paddle refunds it, and only Paddle's webhook settles it. */
#[ORM\Entity]
#[ORM\Table(name: 'payment_refunds')]
#[ORM\Index(name: 'idx_payment_refund_account', columns: ['billing_account_id', 'status'])]
#[ORM\Index(name: 'idx_payment_refund_invoice', columns: ['invoice_id', 'asked_at'])]
class PaymentRefund
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\Column(type: Types::STRING, length: 20, enumType: PaymentRefundStatus::class)]
    private PaymentRefundStatus $status = PaymentRefundStatus::Awaiting;

    /** Paddle's adjustment, once Paddle took the request. */
    #[ORM\Column(type: Types::STRING, length: 255, unique: true, nullable: true)]
    private ?string $adjustmentRef = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $decidedBy = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $decidedByName = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $decidedAt = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $declinedBecause = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $settledAt = null;

    public function __construct(
        #[ORM\ManyToOne(targetEntity: BillingAccount::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private BillingAccount $billingAccount,
        #[ORM\ManyToOne(targetEntity: Invoice::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Invoice $invoice,
        /** The organisation whose Billing page it was asked from, kept as history once it leaves the account. */
        #[ORM\Column(type: 'uuid', nullable: true)]
        private ?Uuid $organisationId,
        /** In the payment's currency's minor unit. */
        #[ORM\Column(type: Types::BIGINT)]
        private int $amount,
        #[ORM\Column(type: Types::STRING, length: 3)]
        private string $currency,
        /** Everything left unrefunded when it was asked, which Paddle is asked for as a full refund when nothing was refunded before. */
        #[ORM\Column(type: Types::BOOLEAN)]
        private bool $fullRefund,
        /** What it was worth in US cents at the ECB rate of `rateDay` when asked; null when no rate was to be had, and it waited. */
        #[ORM\Column(type: Types::BIGINT, nullable: true)]
        private ?int $usdCents,
        #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
        private ?DateTimeImmutable $rateDay,
        #[ORM\Column(type: Types::TEXT)]
        private string $reason,
        #[ORM\ManyToOne(targetEntity: User::class)]
        #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
        private ?User $askedBy,
        #[ORM\Column(type: Types::STRING, length: 255)]
        private string $askedByName,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private DateTimeImmutable $askedAt,
    ) {
        $this->id = Uuid::v7();
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getBillingAccount(): BillingAccount
    {
        return $this->billingAccount;
    }

    public function getInvoice(): Invoice
    {
        return $this->invoice;
    }

    public function getOrganisationId(): ?Uuid
    {
        return $this->organisationId;
    }

    public function getAmount(): int
    {
        return $this->amount;
    }

    public function getCurrency(): string
    {
        return $this->currency;
    }

    public function isFullRefund(): bool
    {
        return $this->fullRefund;
    }

    public function getUsdCents(): ?int
    {
        return $this->usdCents;
    }

    public function getRateDay(): ?DateTimeImmutable
    {
        return $this->rateDay;
    }

    public function getReason(): string
    {
        return $this->reason;
    }

    public function getStatus(): PaymentRefundStatus
    {
        return $this->status;
    }

    public function getAdjustmentRef(): ?string
    {
        return $this->adjustmentRef;
    }

    public function isAskedBy(User $user): bool
    {
        return $this->askedBy?->getId()->equals($user->getId()) ?? false;
    }

    public function getAskedByName(): string
    {
        return $this->askedByName;
    }

    public function getAskedAt(): DateTimeImmutable
    {
        return $this->askedAt;
    }

    public function getDecidedByName(): ?string
    {
        return $this->decidedByName;
    }

    public function getDeclinedBecause(): ?string
    {
        return $this->declinedBecause;
    }

    /** Paddle took it, asked at once or on another agent's approval. */
    public function requested(string $adjustmentRef, ?User $approver, DateTimeImmutable $at): void
    {
        if (PaymentRefundStatus::Awaiting !== $this->status) {
            throw new LogicException('Only a refund not yet asked of Paddle is asked.');
        }

        $this->status = PaymentRefundStatus::Requested;
        $this->adjustmentRef = $adjustmentRef;

        if (null !== $approver) {
            $this->decided($approver, $at);
        }
    }

    public function declined(User $by, string $because, DateTimeImmutable $at): void
    {
        $this->close(PaymentRefundStatus::Declined, $at);
        $this->decided($by, $at);
        $this->declinedBecause = $because;
    }

    public function withdrawn(DateTimeImmutable $at): void
    {
        $this->close(PaymentRefundStatus::Withdrawn, $at);
        $this->decidedAt = $at;
    }

    /** By Paddle's webhook: refunded or rejected. One already settled stays as it is. */
    public function settled(bool $refunded, DateTimeImmutable $at): bool
    {
        if (PaymentRefundStatus::Requested !== $this->status) {
            return false;
        }

        $this->status = $refunded ? PaymentRefundStatus::Refunded : PaymentRefundStatus::Rejected;
        $this->settledAt = $at;

        return true;
    }

    private function close(PaymentRefundStatus $status, DateTimeImmutable $at): void
    {
        if (PaymentRefundStatus::Awaiting !== $this->status) {
            throw new LogicException('A refund awaiting approval is decided once.');
        }

        $this->status = $status;
        $this->settledAt = $at;
    }

    private function decided(User $by, DateTimeImmutable $at): void
    {
        $this->decidedBy = $by;
        $this->decidedByName = $by->getName();
        $this->decidedAt = $at;
    }
}
