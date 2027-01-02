<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** One month of an organisation's included credits: spent before bought ones, and what is left lapses when the month ends (sc-3932). */
#[ORM\Entity]
#[ORM\Table(name: 'included_credit_grants')]
#[ORM\UniqueConstraint(name: 'uniq_included_credit_grant', columns: ['organisation_id', 'period_start'])]
class IncludedCreditGrant
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $used = 0;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $lapsedAt = null;

    /** What the month still allows once its plan, or the month itself, has ended: `amount` goes above it only by what outstanding holds keep. Null while neither has. */
    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $keptAmount = null;

    public function __construct(
        #[ORM\ManyToOne(targetEntity: BillingAccount::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private BillingAccount $billingAccount,
        #[ORM\ManyToOne(targetEntity: Organisation::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Organisation $organisation,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private DateTimeImmutable $periodStart,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private DateTimeImmutable $periodEnd,
        #[ORM\Column(type: Types::INTEGER)]
        private int $amount,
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

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getPeriodStart(): DateTimeImmutable
    {
        return $this->periodStart;
    }

    public function getPeriodEnd(): DateTimeImmutable
    {
        return $this->periodEnd;
    }

    public function getAmount(): int
    {
        return $this->amount;
    }

    public function getUsed(): int
    {
        return $this->used;
    }

    public function getLapsedAt(): ?DateTimeImmutable
    {
        return $this->lapsedAt;
    }

    public function getKeptAmount(): ?int
    {
        return $this->keptAmount;
    }
}
