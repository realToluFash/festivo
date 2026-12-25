<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Interfaces\ServiceAttributionInterface;
use App\Doctrine\Type\MillisecondDateTimeType;
use DateTimeImmutable;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** An event's service once Start service is pressed (sc-4009): the course the room is on and since when, and when it ended. */
#[ORM\Entity]
#[ORM\Table(name: 'service_runs')]
class ServiceRun implements ServiceAttributionInterface
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\OneToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, unique: true, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\Column(type: MillisecondDateTimeType::NAME)]
    private DateTimeImmutable $startedAt;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $startedBy;

    /** Null only when the course was removed from the menu. */
    #[ORM\ManyToOne(targetEntity: MenuCourse::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?MenuCourse $course;

    #[ORM\Column(type: MillisecondDateTimeType::NAME)]
    private DateTimeImmutable $courseSince;

    #[ORM\Column(type: MillisecondDateTimeType::NAME, nullable: true)]
    private ?DateTimeImmutable $endedAt = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $endedBy = null;

    public function __construct(Event $event, MenuCourse $course, DateTimeImmutable $at, ?User $by)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->startedAt = $at;
        $this->startedBy = $by;
        $this->course = $course;
        $this->courseSince = $at;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getStartedAt(): DateTimeImmutable
    {
        return $this->startedAt;
    }

    public function getStartedBy(): ?User
    {
        return $this->startedBy;
    }

    public function getCourse(): ?MenuCourse
    {
        return $this->course;
    }

    public function setCourse(MenuCourse $course, DateTimeImmutable $since): void
    {
        $this->course = $course;
        $this->courseSince = $since;
    }

    public function getCourseSince(): DateTimeImmutable
    {
        return $this->courseSince;
    }

    public function getEndedAt(): ?DateTimeImmutable
    {
        return $this->endedAt;
    }

    public function getEndedBy(): ?User
    {
        return $this->endedBy;
    }

    public function setEnded(DateTimeImmutable $at, User $by): void
    {
        $this->endedAt = $at;
        $this->endedBy = $by;
    }

    public function clearAttribution(): void
    {
        $this->startedBy = null;
        $this->endedBy = null;
    }
}
