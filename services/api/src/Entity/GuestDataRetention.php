<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** An organisation's Delete guest data after an event (sc-30194): the period, kept through Off's absence of a run and through leaving Enterprise, and the one run noticed, fixed with its events when its notice went. Until the organisation is first on Enterprise the period is fixed (sc-150569). */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'guest_data_retentions')]
#[ORM\UniqueConstraint(name: 'uniq_guest_data_retention_organisation', columns: ['organisation_id'])]
#[ORM\Index(name: 'idx_guest_data_retention_run_at', columns: ['run_at'], options: ['where' => '(run_at IS NOT NULL)'])]
class GuestDataRetention
{
    use Timestampable;

    public const array PERIODS = [30, 90, 180, 365];

    /** A notice goes this long before its run, and runs come this far apart. */
    public const string NOTICE = 'P7D';

    public const int FIXED_DAYS = 365;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    /** Null is Off; a period left Enterprise with is kept, and switched off by the plan alone. */
    #[ORM\Column(type: Types::SMALLINT, nullable: true)]
    private ?int $periodDays = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $runAt = null;

    /** @var list<string> those its notice named for guest data */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
    private array $runEventIds = [];

    /** @var list<string> those its notice named for staffing (sc-206777); a run noticed before staffing was covered names none */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true, 'default' => '[]'])]
    private array $runStaffingEventIds = [];

    /** @var list<string> those its notice named for who did what during service (sc-207713); a run noticed before that was covered names none */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true, 'default' => '[]'])]
    private array $runServiceEventIds = [];

    /** @var list<string> those its notice named for who recorded arrivals at the door (sc-210692); a run noticed before that was covered names none */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true, 'default' => '[]'])]
    private array $runDoorEventIds = [];

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $leftEnterpriseAt = null;

    /** True until the organisation is first on Enterprise, and never again after. */
    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $fixedPeriod;

    public function __construct(Organisation $organisation, bool $fixedPeriod)
    {
        $this->id = Uuid::v7();
        $this->organisation = $organisation;
        $this->fixedPeriod = $fixedPeriod;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getPeriodDays(): ?int
    {
        return $this->periodDays;
    }

    public function hasFixedPeriod(): bool
    {
        return $this->fixedPeriod;
    }

    /** The period its runs erase by: the fixed one, or the one an Owner chose on Enterprise. */
    public function getRunDays(): ?int
    {
        return $this->fixedPeriod ? self::FIXED_DAYS : $this->periodDays;
    }

    public function getRunAt(): ?DateTimeImmutable
    {
        return $this->runAt;
    }

    /** @return list<string> */
    public function getRunEventIds(): array
    {
        return $this->runEventIds;
    }

    /** @return list<string> */
    public function getRunStaffingEventIds(): array
    {
        return $this->runStaffingEventIds;
    }

    /** @return list<string> */
    public function getRunServiceEventIds(): array
    {
        return $this->runServiceEventIds;
    }

    /** @return list<string> */
    public function getRunDoorEventIds(): array
    {
        return $this->runDoorEventIds;
    }

    public function getLeftEnterpriseAt(): ?DateTimeImmutable
    {
        return $this->leftEnterpriseAt;
    }

    public function setPeriod(?int $days): void
    {
        $this->periodDays = $days;
        $this->cancelRun();
    }

    /**
     * @param list<string> $guestEventIds
     * @param list<string> $staffingEventIds
     * @param list<string> $serviceEventIds
     * @param list<string> $doorEventIds
     */
    public function schedule(DateTimeImmutable $runAt, array $guestEventIds, array $staffingEventIds = [], array $serviceEventIds = [], array $doorEventIds = []): void
    {
        $this->runAt = $runAt;
        $this->runEventIds = $guestEventIds;
        $this->runStaffingEventIds = $staffingEventIds;
        $this->runServiceEventIds = $serviceEventIds;
        $this->runDoorEventIds = $doorEventIds;
        $this->leftEnterpriseAt = null;
    }

    public function cancelRun(): void
    {
        $this->runAt = null;
        $this->runEventIds = [];
        $this->runStaffingEventIds = [];
        $this->runServiceEventIds = [];
        $this->runDoorEventIds = [];
    }

    /** Enterprise's own setting from now on, Off by default: the fixed period's next run is cancelled. */
    public function joinedEnterprise(): void
    {
        if ($this->fixedPeriod) {
            $this->fixedPeriod = false;
            $this->cancelRun();
        }
    }

    public function leftEnterprise(DateTimeImmutable $at): void
    {
        $this->leftEnterpriseAt = $at;
        $this->cancelRun();
    }
}
