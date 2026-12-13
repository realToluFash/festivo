<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** An organisation's Delete guest data after an event (sc-30194): the period, kept through Off's absence of a run and through leaving Enterprise, and the one run noticed, fixed with its events when its notice went. */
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

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
    private array $runEventIds = [];

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $leftEnterpriseAt = null;

    public function __construct(Organisation $organisation)
    {
        $this->id = Uuid::v7();
        $this->organisation = $organisation;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getPeriodDays(): ?int
    {
        return $this->periodDays;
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

    public function getLeftEnterpriseAt(): ?DateTimeImmutable
    {
        return $this->leftEnterpriseAt;
    }

    public function setPeriod(?int $days): void
    {
        $this->periodDays = $days;
        $this->cancelRun();
    }

    /** @param list<string> $eventIds */
    public function schedule(DateTimeImmutable $runAt, array $eventIds): void
    {
        $this->runAt = $runAt;
        $this->runEventIds = $eventIds;
        $this->leftEnterpriseAt = null;
    }

    public function cancelRun(): void
    {
        $this->runAt = null;
        $this->runEventIds = [];
    }

    public function leftEnterprise(DateTimeImmutable $at): void
    {
        $this->leftEnterpriseAt = $at;
        $this->cancelRun();
    }
}
