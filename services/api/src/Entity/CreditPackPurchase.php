<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** A pack's checkout, opened by the provider's transaction: its credits are added only on the provider's word that it was paid (sc-3932). */
#[ORM\Entity]
#[ORM\Table(name: 'credit_pack_purchases')]
class CreditPackPurchase
{
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $paidAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $failedAt = null;

    /** How many of its credits the refunds and reversals in force cover, taken back or already spent (sc-201663). */
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $creditsCovered = 0;

    /** For reconciliation: the provider has not said how far a refund and a reversal of it overlap, so the larger counts. Its adjustments carry their references. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $overlapUnclear = false;

    public function __construct(
        #[ORM\Id]
        #[ORM\Column(type: Types::STRING, length: 64)]
        private string $transactionRef,
        #[ORM\ManyToOne(targetEntity: BillingAccount::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private BillingAccount $billingAccount,
        #[ORM\ManyToOne(targetEntity: Organisation::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Organisation $organisation,
        #[ORM\ManyToOne(targetEntity: User::class)]
        #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
        private ?User $openedBy,
        #[ORM\Column(type: Types::INTEGER)]
        private int $credits,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private DateTimeImmutable $openedAt,
    ) {
    }

    public function getTransactionRef(): string
    {
        return $this->transactionRef;
    }

    public function getBillingAccount(): BillingAccount
    {
        return $this->billingAccount;
    }

    public function getOpenedBy(): ?User
    {
        return $this->openedBy;
    }

    public function getOpenedAt(): DateTimeImmutable
    {
        return $this->openedAt;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getCredits(): int
    {
        return $this->credits;
    }

    public function getCreditsCovered(): int
    {
        return $this->creditsCovered;
    }

    public function setCreditsCovered(int $creditsCovered): void
    {
        $this->creditsCovered = $creditsCovered;
    }

    public function isOverlapUnclear(): bool
    {
        return $this->overlapUnclear;
    }

    public function setOverlapUnclear(bool $overlapUnclear): void
    {
        $this->overlapUnclear = $overlapUnclear;
    }

    public function getPaidAt(): ?DateTimeImmutable
    {
        return $this->paidAt;
    }

    public function getFailedAt(): ?DateTimeImmutable
    {
        return $this->failedAt;
    }

    public function paid(DateTimeImmutable $at): void
    {
        $this->paidAt ??= $at;
    }

    /** A payment the provider reports failed, until it reports one paid: a buyer may try again in the same checkout. */
    public function failed(DateTimeImmutable $at): void
    {
        if (null === $this->paidAt) {
            $this->failedAt = $at;
        }
    }
}
