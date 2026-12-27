<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Interfaces\ServiceAttributionInterface;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A guest's new dish for one course, made by a Change a plate request at the table (sc-105404). The latest one is what their order for that course is made with, or was changed to. */
#[ORM\Entity]
#[ORM\Table(name: 'plate_changes')]
#[ORM\Index(name: 'idx_plate_change_guest', columns: ['guest_id', 'course_id'])]
class PlateChange implements ServiceAttributionInterface
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\ManyToOne(targetEntity: MenuCourse::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private MenuCourse $course;

    #[ORM\ManyToOne(targetEntity: Guest::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Guest $guest;

    #[ORM\ManyToOne(targetEntity: MenuDish::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private MenuDish $dish;

    #[ORM\ManyToOne(targetEntity: MenuDishVariant::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?MenuDishVariant $variant;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $madeAt;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $madeBy;

    public function __construct(Guest $guest, MenuDish $dish, ?MenuDishVariant $variant, DateTimeImmutable $at, User $by)
    {
        $this->id = Uuid::v7();
        $this->event = $guest->getEvent();
        $this->course = $dish->getCourse();
        $this->guest = $guest;
        $this->dish = $dish;
        $this->variant = $variant;
        $this->madeAt = $at;
        $this->madeBy = $by;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getCourse(): MenuCourse
    {
        return $this->course;
    }

    public function getGuest(): Guest
    {
        return $this->guest;
    }

    public function getDish(): MenuDish
    {
        return $this->dish;
    }

    public function getVariant(): ?MenuDishVariant
    {
        return $this->variant;
    }

    public function getMadeAt(): DateTimeImmutable
    {
        return $this->madeAt;
    }

    public function getMadeBy(): ?User
    {
        return $this->madeBy;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function clearAttribution(): void
    {
        $this->madeBy = null;
    }
}
