<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\CreditLedgerKind;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** One change to a billing account's credits. A trigger adds it to the account's balance and refuses any edit or delete, so the balance is always the lines' sum (sc-3932). */
#[ORM\Entity]
#[ORM\Table(name: 'credit_ledger_entries')]
#[ORM\UniqueConstraint(name: 'uniq_credit_ledger_reference', columns: ['kind', 'reference'])]
#[ORM\Index(name: 'idx_credit_ledger_account', columns: ['billing_account_id', 'occurred_at'])]
#[ORM\Index(name: 'idx_credit_ledger_organisation', columns: ['organisation_id'])]
class CreditLedgerEntry
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    public function __construct(
        #[ORM\ManyToOne(targetEntity: BillingAccount::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private BillingAccount $billingAccount,
        /** The organisation that spent or was given the credits, kept as history once it is purged from a pooled account. */
        #[ORM\Column(type: 'uuid', nullable: true)]
        private ?Uuid $organisationId,
        #[ORM\Column(type: Types::STRING, length: 20, enumType: CreditLedgerKind::class)]
        private CreditLedgerKind $kind,
        /** Signed: what the line adds to the balance. */
        #[ORM\Column(type: Types::INTEGER)]
        private int $credits,
        /** What it answers for, once per kind: a provider transaction, a usage record, a month's grant. */
        #[ORM\Column(type: Types::STRING, length: 255)]
        private string $reference,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private DateTimeImmutable $occurredAt,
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

    public function getOrganisationId(): ?Uuid
    {
        return $this->organisationId;
    }

    public function getKind(): CreditLedgerKind
    {
        return $this->kind;
    }

    public function getCredits(): int
    {
        return $this->credits;
    }

    public function getReference(): string
    {
        return $this->reference;
    }

    public function getOccurredAt(): DateTimeImmutable
    {
        return $this->occurredAt;
    }
}
