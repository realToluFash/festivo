<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** The card subscription a contract's term took over from, cancelled at once and asked again each hour until Paddle confirms it, its unused days then refunded (sc-170199). Its Paddle events change nothing from the term's start. */
#[ORM\Entity]
#[ORM\Table(name: 'contract_card_cancels')]
class ContractCardCancel
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $confirmedAt = null;

    /** Paddle's words the last time it did not cancel. */
    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $refusal = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $staffEmailedAt = null;

    public function __construct(
        #[ORM\OneToOne(targetEntity: Contract::class)]
        #[ORM\JoinColumn(nullable: false, unique: true, onDelete: 'CASCADE')]
        private Contract $contract,
        #[ORM\Column(type: Types::STRING, length: 255, unique: true)]
        private string $subscriptionRef,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private DateTimeImmutable $termStartedAt,
    ) {
        $this->id = Uuid::v7();
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getContract(): Contract
    {
        return $this->contract;
    }

    public function getSubscriptionRef(): string
    {
        return $this->subscriptionRef;
    }

    public function getTermStartedAt(): DateTimeImmutable
    {
        return $this->termStartedAt;
    }

    public function getConfirmedAt(): ?DateTimeImmutable
    {
        return $this->confirmedAt;
    }

    public function confirmed(DateTimeImmutable $at): void
    {
        $this->confirmedAt = $at;
        $this->refusal = null;
    }

    public function getRefusal(): ?string
    {
        return $this->refusal;
    }

    public function refused(string $words): void
    {
        $this->refusal = $words;
    }

    public function getStaffEmailedAt(): ?DateTimeImmutable
    {
        return $this->staffEmailedAt;
    }

    public function staffEmailed(DateTimeImmutable $at): void
    {
        $this->staffEmailedAt = $at;
    }
}
