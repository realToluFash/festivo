<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Type\MillisecondDateTimeType;
use DateTimeImmutable;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A section of the room while it is Behind (sc-4026): when it fell Behind, kept as its tables come and go so its alert keeps its place. */
#[ORM\Entity]
#[ORM\Table(name: 'service_section_behinds')]
class ServiceSectionBehind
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

    #[ORM\Column(type: MillisecondDateTimeType::NAME)]
    private DateTimeImmutable $since;

    public function __construct(Event $event, SeatingSection $section, DateTimeImmutable $since)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->section = $section;
        $this->since = $since;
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

    public function getSince(): DateTimeImmutable
    {
        return $this->since;
    }
}
