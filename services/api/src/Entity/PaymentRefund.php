<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\PaymentRefundStatus;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use LogicException;
use Symfony\Component\Uid\Uuid;

/** A refund support asked of a payment Paddle took (sc-147456). Soirely never moves the money: Paddle refunds it, and Paddle's webhook settles it, or the settling run when Paddle's answer was lost (sc-166197). */
#[ORM\Entity]
#[ORM\Table(name: 'payment_refunds')]
#[ORM\Index(name: 'idx_payment_refund_account', columns: ['billing_account_id', 'status'])]
#[ORM\Index(name: 'idx_payment_refund_invoice', columns: ['invoice_id', 'asked_at'])]
class PaymentRefund
{
    /** The fingerprint of a refund a contract's term asked for its card's unused days (sc-170199). */
    public const string FOR_TERM = 'contract-term';

    public const int ASK_KEY_MAXIMUM = 255;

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

    /** When it was kept to be asked of Paddle, at once or on approval: a refund Paddle holds that was made before it is not this one (sc-166197). */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $requestedAt = null;

    /** The asker's Idempotency-Key, hashed, so the same ask sent again is answered as it was rather than asked of Paddle twice (sc-166197). */
    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $askKey = null;

    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $askFingerprint = null;

    /** The immediate cancellation it is for, once staff said so (sc-202823). */
    #[ORM\ManyToOne(targetEntity: SupportCancellation::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?SupportCancellation $cancellation = null;

    /** Who matched it to that cancellation after it was asked for; null when it was asked for it. */
    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $matchedByName = null;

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

    public function getCancellation(): ?SupportCancellation
    {
        return $this->cancellation;
    }

    public function setCancellation(?SupportCancellation $cancellation): void
    {
        $this->cancellation = $cancellation;
    }

    public function getMatchedByName(): ?string
    {
        return $this->matchedByName;
    }

    public function setMatchedByName(?string $matchedByName): void
    {
        $this->matchedByName = $matchedByName;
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

    public function isDecidedBy(User $user): bool
    {
        return $this->decidedBy?->getId()->equals($user->getId()) ?? false;
    }

    public function getRequestedAt(): ?DateTimeImmutable
    {
        return $this->requestedAt;
    }

    public function getSettledAt(): ?DateTimeImmutable
    {
        return $this->settledAt;
    }

    /** Kept for Paddle, and Paddle's answer not heard: not taken, nor refused, by Paddle as far as Soirely knows (sc-166197). */
    public function isUnheard(): bool
    {
        return PaymentRefundStatus::Requested === $this->status && null === $this->adjustmentRef;
    }

    public function isAskedWith(string $key, string $fingerprint): bool
    {
        return $key === $this->askKey && $fingerprint === $this->askFingerprint;
    }

    public function isForTerm(): bool
    {
        return self::FOR_TERM === $this->askFingerprint;
    }

    public function setAskedWith(string $key, string $fingerprint): void
    {
        $this->askKey = $key;
        $this->askFingerprint = $fingerprint;
    }

    public function getDecidedByName(): ?string
    {
        return $this->decidedByName;
    }

    public function getDeclinedBecause(): ?string
    {
        return $this->declinedBecause;
    }

    /** Kept as asked before Paddle is asked, at once or on another agent's approval, so an answer lost leaves a refund in flight (sc-166197). */
    public function requested(?User $approver, DateTimeImmutable $at): void
    {
        if (PaymentRefundStatus::Awaiting !== $this->status) {
            throw new LogicException('Only a refund not yet asked of Paddle is asked.');
        }

        $this->status = PaymentRefundStatus::Requested;
        $this->requestedAt = $at;

        if (null !== $approver) {
            $this->decided($approver, $at);
        }
    }

    /** Paddle took it: its answer, or the adjustment Soirely found it holds once the answer was lost. */
    public function heard(string $adjustmentRef): void
    {
        if (!$this->isUnheard()) {
            throw new LogicException('Only a refund asked of Paddle and not yet heard of is heard.');
        }

        $this->adjustmentRef = $adjustmentRef;
    }

    /** Paddle refused an approval when asked: it awaits approval again, as though nobody had approved it. */
    public function awaitingAgain(): void
    {
        if (!$this->isUnheard()) {
            throw new LogicException('Only a refund asked of Paddle and not yet heard of goes back to awaiting.');
        }

        $this->status = PaymentRefundStatus::Awaiting;
        $this->requestedAt = null;
        $this->decidedBy = null;
        $this->decidedByName = null;
        $this->decidedAt = null;
    }

    /** Paddle holds no refund that is this one: Refund not made. */
    public function unmade(DateTimeImmutable $at): void
    {
        if (!$this->isUnheard()) {
            throw new LogicException('Only a refund not yet heard of is found unmade.');
        }

        $this->status = PaymentRefundStatus::Unmade;
        $this->settledAt = $at;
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
