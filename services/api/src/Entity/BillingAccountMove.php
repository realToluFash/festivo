<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\BillingAccountMoveKind;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A join or a Pay separately waiting for the subscription's renewal (sc-3944); the history keeps it once it goes. */
#[ORM\Entity]
#[ORM\Table(name: 'billing_account_moves')]
#[ORM\UniqueConstraint(name: 'uniq_billing_account_move_subscription', columns: ['subscription_id'])]
#[ORM\Index(name: 'idx_billing_account_move_account', columns: ['billing_account_id'])]
class BillingAccountMove
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Subscription::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Subscription $subscription;

    #[ORM\Column(type: Types::STRING, length: 10, enumType: BillingAccountMoveKind::class)]
    private BillingAccountMoveKind $kind;

    #[ORM\ManyToOne(targetEntity: BillingAccount::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private BillingAccount $billingAccount;

    /** The side that asked, which alone may withdraw a Pay separately. */
    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $chosenFrom;

    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $chosenBy;

    /** Null while a joining subscription's open payment waits to be settled. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $dueAt;

    /** Whether the provider already bills the subscription to the account it joins, so a cancelled join is told to it too. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $providerMoved = false;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $chosenAt;

    public function __construct(
        Subscription $subscription,
        BillingAccountMoveKind $kind,
        BillingAccount $billingAccount,
        Organisation $chosenFrom,
        ?Uuid $chosenBy,
        ?DateTimeImmutable $dueAt,
        DateTimeImmutable $chosenAt,
    ) {
        $this->id = Uuid::v7();
        $this->subscription = $subscription;
        $this->kind = $kind;
        $this->billingAccount = $billingAccount;
        $this->chosenFrom = $chosenFrom;
        $this->chosenBy = $chosenBy;
        $this->dueAt = $dueAt;
        $this->chosenAt = $chosenAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getSubscription(): Subscription
    {
        return $this->subscription;
    }

    public function getKind(): BillingAccountMoveKind
    {
        return $this->kind;
    }

    public function isJoin(): bool
    {
        return BillingAccountMoveKind::Join === $this->kind;
    }

    public function getBillingAccount(): BillingAccount
    {
        return $this->billingAccount;
    }

    public function getChosenFrom(): Organisation
    {
        return $this->chosenFrom;
    }

    public function getChosenBy(): ?Uuid
    {
        return $this->chosenBy;
    }

    public function getDueAt(): ?DateTimeImmutable
    {
        return $this->dueAt;
    }

    public function fallsDueAt(DateTimeImmutable $dueAt): void
    {
        $this->dueAt = $dueAt;
    }

    public function isProviderMoved(): bool
    {
        return $this->providerMoved;
    }

    public function markProviderMoved(): void
    {
        $this->providerMoved = true;
    }

    public function getChosenAt(): DateTimeImmutable
    {
        return $this->chosenAt;
    }
}
