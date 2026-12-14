<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Type\MillisecondDateTimeType;
use DateTimeImmutable;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** What the floor lead answered about firing one course (sc-4009): the suggestion held back by Not yet, and the run of show's prompt dismissed by Not now. */
#[ORM\Entity]
#[ORM\Table(name: 'service_cues')]
class ServiceCue
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\OneToOne(targetEntity: MenuCourse::class)]
    #[ORM\JoinColumn(nullable: false, unique: true, onDelete: 'CASCADE')]
    private MenuCourse $course;

    /** The suggestion to fire this course shows again from here. */
    #[ORM\Column(type: MillisecondDateTimeType::NAME, nullable: true)]
    private ?DateTimeImmutable $heldUntil = null;

    #[ORM\Column(type: MillisecondDateTimeType::NAME, nullable: true)]
    private ?DateTimeImmutable $promptDismissedAt = null;

    public function __construct(MenuCourse $course)
    {
        $this->id = Uuid::v7();
        $this->event = $course->getEvent();
        $this->course = $course;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getCourse(): MenuCourse
    {
        return $this->course;
    }

    public function getHeldUntil(): ?DateTimeImmutable
    {
        return $this->heldUntil;
    }

    public function setHeldUntil(DateTimeImmutable $heldUntil): void
    {
        $this->heldUntil = $heldUntil;
    }

    public function getPromptDismissedAt(): ?DateTimeImmutable
    {
        return $this->promptDismissedAt;
    }

    public function setPromptDismissedAt(DateTimeImmutable $at): void
    {
        $this->promptDismissedAt = $at;
    }
}
