<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A contract save, written before the provider is asked for its invoice and settled once Soirely knows what became of that invoice (sc-121152): kept by the saved contract, never issued, or cancelled. One left open is settled by the hourly contracts run. */
#[ORM\Entity]
#[ORM\Table(name: 'contract_saves')]
#[ORM\Index(name: 'idx_contract_save_open', columns: ['settled_at', 'began_at'])]
class ContractSave
{
    /** The id of the contract the save would keep, which the provider's invoice carries. */
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    #[ORM\ManyToOne(targetEntity: BillingAccount::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private BillingAccount $billingAccount;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $beganAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $settledAt = null;

    public function __construct(Contract $contract, DateTimeImmutable $beganAt)
    {
        $this->id = $contract->getId();
        $this->organisation = $contract->getOrganisation();
        $this->billingAccount = $contract->getBillingAccount();
        $this->beganAt = $beganAt;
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

    public function getBeganAt(): DateTimeImmutable
    {
        return $this->beganAt;
    }

    public function getSettledAt(): ?DateTimeImmutable
    {
        return $this->settledAt;
    }

    public function settle(DateTimeImmutable $at): void
    {
        $this->settledAt = $at;
    }
}
