<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Type\MillisecondDateTimeType;
use DateTimeImmutable;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** One stretch somebody was on a station, as their own or As well (sc-4029): StaffMember keeps only where they are now. Written by StationSpellListener alone. */
#[ORM\Entity]
#[ORM\Table(name: 'station_spells')]
class StationSpell
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: StaffMember::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private StaffMember $person;

    #[ORM\ManyToOne(targetEntity: StaffStation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private StaffStation $station;

    #[ORM\Column(type: MillisecondDateTimeType::NAME)]
    private DateTimeImmutable $since;

    /** Null while they are on it; ahead of now for an As well, which ends with its shift. */
    #[ORM\Column(type: MillisecondDateTimeType::NAME, nullable: true)]
    private ?DateTimeImmutable $until;

    public function __construct(StaffMember $person, StaffStation $station, DateTimeImmutable $since, ?DateTimeImmutable $until)
    {
        $this->id = Uuid::v7();
        $this->person = $person;
        $this->station = $station;
        $this->since = $since;
        $this->until = $until;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getPerson(): StaffMember
    {
        return $this->person;
    }

    public function getStation(): StaffStation
    {
        return $this->station;
    }

    public function getSince(): DateTimeImmutable
    {
        return $this->since;
    }

    public function getUntil(): ?DateTimeImmutable
    {
        return $this->until;
    }
}
