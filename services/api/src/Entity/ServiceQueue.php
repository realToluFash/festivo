<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Interfaces\ServiceAttributionInterface;
use App\Doctrine\Type\MillisecondDateTimeType;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** The order a section's tables get their trays (sc-36033), by serving-table key. A key no longer in the section is passed over, and one not here joins the end. */
#[ORM\Entity]
#[ORM\Table(name: 'service_queues')]
class ServiceQueue implements ServiceAttributionInterface
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\OneToOne(targetEntity: SeatingSection::class)]
    #[ORM\JoinColumn(nullable: false, unique: true, onDelete: 'CASCADE')]
    private SeatingSection $section;

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON)]
    private array $places;

    #[ORM\Column(type: Types::INTEGER)]
    private int $version = 0;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $changedBy = null;

    #[ORM\Column(type: MillisecondDateTimeType::NAME, nullable: true)]
    private ?DateTimeImmutable $changedAt = null;

    /** @param list<string> $places */
    public function __construct(Event $event, SeatingSection $section, array $places)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->section = $section;
        $this->places = $places;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getSection(): SeatingSection
    {
        return $this->section;
    }

    /** @return list<string> */
    public function getPlaces(): array
    {
        return $this->places;
    }

    /**
     * As the plan now has the section: not a lead's change, so the version and who changed it stay.
     *
     * @param list<string> $places
     */
    public function follow(array $places): void
    {
        $this->places = $places;
    }

    /** @param list<string> $places */
    public function reorder(array $places, User $by, DateTimeImmutable $at): void
    {
        $this->places = $places;
        $this->changedBy = $by;
        $this->changedAt = $at;
        ++$this->version;
    }

    public function getVersion(): int
    {
        return $this->version;
    }

    public function getChangedBy(): ?User
    {
        return $this->changedBy;
    }

    public function getChangedAt(): ?DateTimeImmutable
    {
        return $this->changedAt;
    }

    public function clearAttribution(): void
    {
        $this->changedBy = null;
    }
}
