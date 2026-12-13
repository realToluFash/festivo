<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** An Enterprise trial staff gave an organisation, on the `manual` rail with no card (sc-147457). Kept after it ends, so the organisation is known to have had it. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'trials')]
#[ORM\Index(name: 'idx_trial_organisation', columns: ['organisation_id'])]
class Trial
{
    use Timestampable;

    public const int REASON_MAXIMUM = 2000;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $startedAt;

    /** Moved on by an extension; the ending-soon email follows it. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $endsAt;

    #[ORM\Column(type: Types::STRING, length: 255)]
    private string $agentName;

    #[ORM\Column(type: Types::STRING, length: self::REASON_MAXIMUM)]
    private string $reason;

    #[ORM\Column(type: Types::INTEGER)]
    private int $extensions = 0;

    #[ORM\Column(type: Types::INTEGER)]
    private int $extendedDays = 0;

    /** For the end it was sent about: an extension that moves the end sends it again for the new one. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $endingRemindedFor = null;

    /** When it returned the organisation to Free, or a contract replaced it. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $endedAt = null;

    public function __construct(
        Organisation $organisation,
        DateTimeImmutable $startedAt,
        DateTimeImmutable $endsAt,
        string $agentName,
        string $reason,
    ) {
        $this->id = Uuid::v7();
        $this->organisation = $organisation;
        $this->startedAt = $startedAt;
        $this->endsAt = $endsAt;
        $this->agentName = $agentName;
        $this->reason = $reason;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getStartedAt(): DateTimeImmutable
    {
        return $this->startedAt;
    }

    public function getEndsAt(): DateTimeImmutable
    {
        return $this->endsAt;
    }

    public function setEndsAt(DateTimeImmutable $endsAt): void
    {
        $this->endsAt = $endsAt;
    }

    public function getAgentName(): string
    {
        return $this->agentName;
    }

    public function getReason(): string
    {
        return $this->reason;
    }

    public function getExtensions(): int
    {
        return $this->extensions;
    }

    public function setExtensions(int $extensions): void
    {
        $this->extensions = $extensions;
    }

    public function getExtendedDays(): int
    {
        return $this->extendedDays;
    }

    public function setExtendedDays(int $extendedDays): void
    {
        $this->extendedDays = $extendedDays;
    }

    public function getEndingRemindedFor(): ?DateTimeImmutable
    {
        return $this->endingRemindedFor;
    }

    public function setEndingRemindedFor(DateTimeImmutable $endingRemindedFor): void
    {
        $this->endingRemindedFor = $endingRemindedFor;
    }

    public function getEndedAt(): ?DateTimeImmutable
    {
        return $this->endedAt;
    }

    public function setEndedAt(DateTimeImmutable $endedAt): void
    {
        $this->endedAt = $endedAt;
    }
}
