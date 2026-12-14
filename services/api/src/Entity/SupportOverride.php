<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\CatalogueLimit;
use App\Enum\PlanFeature;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** Soirely support lifting one limit or turning on one feature for one organisation until the end of a day in UTC, at most the catalogue's days away (sc-147454). It always ends, on its date or by staff; it is never deleted. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'support_overrides')]
#[ORM\Index(name: 'idx_support_override_organisation', columns: ['organisation_id', 'ends_at'])]
class SupportOverride
{
    use Timestampable;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    /** Null when it turns on a feature. */
    #[ORM\Column(name: 'limit_name', type: Types::STRING, length: 32, nullable: true, enumType: CatalogueLimit::class)]
    private ?CatalogueLimit $limit;

    /** Null when it lifts a limit. */
    #[ORM\Column(type: Types::STRING, length: 32, nullable: true, enumType: PlanFeature::class)]
    private ?PlanFeature $feature;

    /** The lifted limit's amount; null for a feature, which is On. */
    #[ORM\Column(type: Types::BIGINT, nullable: true)]
    private ?int $value;

    /** The first instant it no longer applies: the day after its last, at midnight UTC. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $endsAt;

    #[ORM\Column(type: 'uuid')]
    private Uuid $agentId;

    #[ORM\Column(type: Types::STRING, length: 255)]
    private string $agentName;

    #[ORM\Column(type: Types::STRING, length: 2000)]
    private string $reason;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $addedAt;

    /** When staff ended it before its date; null while it runs and once it ends on its date. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $endedAt = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $endedByName = null;

    #[ORM\Column(type: Types::STRING, length: 2000, nullable: true)]
    private ?string $endReason = null;

    /** Whether its ending on its date is in the Audit log (sc-169216); an override ended by staff never gets that entry. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $lapseRecorded = false;

    public function __construct(
        Organisation $organisation,
        ?CatalogueLimit $limit,
        ?PlanFeature $feature,
        ?int $value,
        DateTimeImmutable $endsAt,
        User $agent,
        string $reason,
        DateTimeImmutable $addedAt,
    ) {
        $this->id = Uuid::v7();
        $this->organisation = $organisation;
        $this->limit = $limit;
        $this->feature = $feature;
        $this->value = $value;
        $this->endsAt = $endsAt;
        $this->agentId = $agent->getId();
        $this->agentName = $agent->getName();
        $this->reason = $reason;
        $this->addedAt = $addedAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getLimit(): ?CatalogueLimit
    {
        return $this->limit;
    }

    public function getFeature(): ?PlanFeature
    {
        return $this->feature;
    }

    public function getValue(): ?int
    {
        return $this->value;
    }

    public function getEndsAt(): DateTimeImmutable
    {
        return $this->endsAt;
    }

    public function getAgentId(): Uuid
    {
        return $this->agentId;
    }

    public function getAgentName(): string
    {
        return $this->agentName;
    }

    public function getReason(): string
    {
        return $this->reason;
    }

    public function getAddedAt(): DateTimeImmutable
    {
        return $this->addedAt;
    }

    public function getEndedAt(): ?DateTimeImmutable
    {
        return $this->endedAt;
    }

    public function setEndedAt(DateTimeImmutable $endedAt): void
    {
        $this->endedAt = $endedAt;
    }

    public function getEndedByName(): ?string
    {
        return $this->endedByName;
    }

    public function setEndedByName(string $endedByName): void
    {
        $this->endedByName = $endedByName;
    }

    public function getEndReason(): ?string
    {
        return $this->endReason;
    }

    public function setEndReason(string $endReason): void
    {
        $this->endReason = $endReason;
    }

    public function isLapseRecorded(): bool
    {
        return $this->lapseRecorded;
    }

    public function markLapseRecorded(): void
    {
        $this->lapseRecorded = true;
    }
}
