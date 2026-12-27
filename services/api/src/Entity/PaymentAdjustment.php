<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A refund Paddle made or declined that support did not ask for in Soirely, heard from its webhook or recorded by staff (sc-202823). One support asked for is a PaymentRefund. */
#[ORM\Entity]
#[ORM\Table(name: 'payment_adjustments')]
#[ORM\Index(name: 'idx_payment_adjustment_invoice', columns: ['invoice_id'])]
class PaymentAdjustment
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: SupportCancellation::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?SupportCancellation $cancellation = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $matchedByName = null;

    public function __construct(
        #[ORM\ManyToOne(targetEntity: Invoice::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Invoice $invoice,
        #[ORM\Column(type: Types::STRING, length: 255, unique: true)]
        private string $adjustmentRef,
        /** In the payment's currency's minor unit. */
        #[ORM\Column(type: Types::BIGINT)]
        private int $amount,
        #[ORM\Column(type: Types::BOOLEAN)]
        private bool $refunded,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private DateTimeImmutable $answeredAt,
    ) {
        $this->id = Uuid::v7();
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getInvoice(): Invoice
    {
        return $this->invoice;
    }

    public function getAdjustmentRef(): string
    {
        return $this->adjustmentRef;
    }

    public function getAmount(): int
    {
        return $this->amount;
    }

    public function setAmount(int $amount): void
    {
        $this->amount = $amount;
    }

    public function isRefunded(): bool
    {
        return $this->refunded;
    }

    public function setRefunded(bool $refunded): void
    {
        $this->refunded = $refunded;
    }

    public function getAnsweredAt(): DateTimeImmutable
    {
        return $this->answeredAt;
    }

    public function setAnsweredAt(DateTimeImmutable $answeredAt): void
    {
        $this->answeredAt = $answeredAt;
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
}
