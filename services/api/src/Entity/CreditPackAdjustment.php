<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\CreditPackAdjustmentAction;
use App\Enum\CreditPackAdjustmentOutcome;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** One of the provider's adjustments of a pack's payment, kept with its outcome for reconciliation (sc-201663). It can come before its purchase, so it names the transaction with no key on it. */
#[ORM\Entity]
#[ORM\Table(name: 'credit_pack_adjustments')]
#[ORM\Index(name: 'idx_credit_pack_adjustment_transaction', columns: ['transaction_ref'])]
class CreditPackAdjustment
{
    /** Null until its credits are worked out, and again once the provider says it is reversed. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $appliedAt = null;

    #[ORM\Column(type: Types::STRING, length: 20, nullable: true, enumType: CreditPackAdjustmentOutcome::class)]
    private ?CreditPackAdjustmentOutcome $outcome = null;

    /** Signed: what its ledger lines add to the balance. */
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $credits = 0;

    /** Credits it covers that a closed account no longer holds, or could not be given back. */
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $unrecovered = 0;

    public function __construct(
        #[ORM\Id]
        #[ORM\Column(type: Types::STRING, length: 64)]
        private string $adjustmentRef,
        #[ORM\Column(type: Types::STRING, length: 64)]
        private string $transactionRef,
        #[ORM\Column(type: Types::STRING, length: 30, enumType: CreditPackAdjustmentAction::class)]
        private CreditPackAdjustmentAction $action,
        /** The provider's status for one a later adjustment undid. */
        #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
        private bool $reversed,
        #[ORM\Column(type: Types::STRING, length: 3)]
        private string $currency,
        /** In minor units, tax included, never negative. */
        #[ORM\Column(type: Types::INTEGER)]
        private int $total,
        #[ORM\Column(type: Types::INTEGER)]
        private int $tax,
        #[ORM\Column(type: Types::STRING, length: 3)]
        private string $paidCurrency,
        #[ORM\Column(type: Types::INTEGER)]
        private int $paidTotal,
        #[ORM\Column(type: Types::INTEGER)]
        private int $paidTax,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private DateTimeImmutable $occurredAt,
        /** What the provider last said the whole payment has returned, over all its adjustments: the same on every row of a transaction. Null when it did not say. */
        #[ORM\Column(type: Types::INTEGER, nullable: true)]
        private ?int $returnedTotal = null,
        #[ORM\Column(type: Types::INTEGER, nullable: true)]
        private ?int $returnedTax = null,
    ) {
    }

    public function getAdjustmentRef(): string
    {
        return $this->adjustmentRef;
    }

    public function getTransactionRef(): string
    {
        return $this->transactionRef;
    }

    public function getAction(): CreditPackAdjustmentAction
    {
        return $this->action;
    }

    public function isReversed(): bool
    {
        return $this->reversed;
    }

    public function setReversed(bool $reversed): void
    {
        $this->reversed = $reversed;
    }

    public function getTotal(): int
    {
        return $this->total;
    }

    public function getTax(): int
    {
        return $this->tax;
    }

    public function getPaidTotal(): int
    {
        return $this->paidTotal;
    }

    public function getPaidTax(): int
    {
        return $this->paidTax;
    }

    public function getOccurredAt(): DateTimeImmutable
    {
        return $this->occurredAt;
    }

    public function getReturnedTotal(): ?int
    {
        return $this->returnedTotal;
    }

    public function setReturnedTotal(?int $returnedTotal): void
    {
        $this->returnedTotal = $returnedTotal;
    }

    public function getReturnedTax(): ?int
    {
        return $this->returnedTax;
    }

    public function setReturnedTax(?int $returnedTax): void
    {
        $this->returnedTax = $returnedTax;
    }

    public function isComparable(): bool
    {
        return $this->currency === $this->paidCurrency && $this->paidTotal > 0;
    }

    public function getAppliedAt(): ?DateTimeImmutable
    {
        return $this->appliedAt;
    }

    public function setAppliedAt(?DateTimeImmutable $appliedAt): void
    {
        $this->appliedAt = $appliedAt;
    }

    public function getOutcome(): ?CreditPackAdjustmentOutcome
    {
        return $this->outcome;
    }

    public function setOutcome(CreditPackAdjustmentOutcome $outcome): void
    {
        $this->outcome = $outcome;
    }

    public function getCredits(): int
    {
        return $this->credits;
    }

    public function setCredits(int $credits): void
    {
        $this->credits = $credits;
    }

    public function getUnrecovered(): int
    {
        return $this->unrecovered;
    }

    public function setUnrecovered(int $unrecovered): void
    {
        $this->unrecovered = $unrecovered;
    }
}
