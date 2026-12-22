<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\CreditCorrectionKind;
use App\Enum\CreditCorrectionStatus;
use App\Enum\UsageKind;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use LogicException;
use Symfony\Component\Uid\Uuid;

/** A grant or credit back support made on a billing account (sc-147455). Applied, it is one ledger line whose reference is `support/` and this id; above the catalogue's amount it waits for a second agent first. */
#[ORM\Entity]
#[ORM\Table(name: 'credit_corrections')]
#[ORM\Index(name: 'idx_credit_correction_account', columns: ['billing_account_id', 'status'])]
#[ORM\Index(name: 'idx_credit_correction_line', columns: ['billing_account_id', 'channel', 'line_date'])]
#[ORM\Index(name: 'idx_credit_correction_stretch', columns: ['billing_account_id', 'channel', 'covers_from'])]
class CreditCorrection
{
    public const string REFERENCE = 'support/';

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\Column(type: Types::STRING, length: 20, enumType: CreditCorrectionStatus::class)]
    private CreditCorrectionStatus $status = CreditCorrectionStatus::Awaiting;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $decidedBy = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $decidedByName = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $decidedAt = null;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $declinedBecause = null;

    public function __construct(
        #[ORM\ManyToOne(targetEntity: BillingAccount::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private BillingAccount $billingAccount,
        /** The organisation whose Billing page it was made from, kept as history once it leaves the account. */
        #[ORM\Column(type: 'uuid', nullable: true)]
        private ?Uuid $organisationId,
        #[ORM\Column(type: Types::STRING, length: 20, enumType: CreditCorrectionKind::class)]
        private CreditCorrectionKind $kind,
        #[ORM\Column(type: Types::INTEGER)]
        private int $credits,
        /** A credit back's line: the channel and the day, in that organisation's time zone, and how many it sent then. */
        #[ORM\Column(type: Types::STRING, length: 20, nullable: true, enumType: UsageKind::class)]
        private ?UsageKind $channel,
        #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
        private ?DateTimeImmutable $lineDate,
        #[ORM\Column(type: Types::INTEGER, nullable: true)]
        private ?int $lineUnits,
        /** The stretch of time a credit back's line covers, in UTC: that organisation's day when it was made, so a later change to its time zone does not move the sends it counts against (sc-169340). */
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
        private ?DateTimeImmutable $coversFrom,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
        private ?DateTimeImmutable $coversUntil,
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

    public function reference(): string
    {
        return self::REFERENCE . $this->id->toRfc4122();
    }

    public function getBillingAccount(): BillingAccount
    {
        return $this->billingAccount;
    }

    public function getOrganisationId(): ?Uuid
    {
        return $this->organisationId;
    }

    public function getKind(): CreditCorrectionKind
    {
        return $this->kind;
    }

    public function getCredits(): int
    {
        return $this->credits;
    }

    public function getChannel(): ?UsageKind
    {
        return $this->channel;
    }

    public function getLineDate(): ?DateTimeImmutable
    {
        return $this->lineDate;
    }

    public function getLineUnits(): ?int
    {
        return $this->lineUnits;
    }

    public function getCoversFrom(): ?DateTimeImmutable
    {
        return $this->coversFrom;
    }

    public function getCoversUntil(): ?DateTimeImmutable
    {
        return $this->coversUntil;
    }

    public function getReason(): string
    {
        return $this->reason;
    }

    public function getStatus(): CreditCorrectionStatus
    {
        return $this->status;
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

    public function applied(?User $approver, DateTimeImmutable $at): void
    {
        $this->decide(CreditCorrectionStatus::Applied, $approver, $at);
    }

    public function declined(User $by, string $because, DateTimeImmutable $at): void
    {
        $this->decide(CreditCorrectionStatus::Declined, $by, $at);
        $this->declinedBecause = $because;
    }

    public function withdrawn(DateTimeImmutable $at): void
    {
        $this->decide(CreditCorrectionStatus::Withdrawn, null, $at);
    }

    private function decide(CreditCorrectionStatus $status, ?User $by, DateTimeImmutable $at): void
    {
        if (CreditCorrectionStatus::Awaiting !== $this->status) {
            throw new LogicException('A correction is decided once.');
        }

        $this->status = $status;
        $this->decidedBy = $by;
        $this->decidedByName = $by?->getName();
        $this->decidedAt = $at;
    }
}
