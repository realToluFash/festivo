<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Interfaces\ServiceAttributionInterface;
use App\Doctrine\Type\MillisecondDateTimeType;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** What a person chose for one guest in place of an item run out (sc-59384): another item of the course, or without. The last choice stands. */
#[ORM\Entity]
#[ORM\Table(name: 'service_replacements')]
#[ORM\Index(name: 'idx_service_replacement_event', columns: ['event_id'])]
#[ORM\UniqueConstraint(name: 'uniq_service_replacement', columns: ['course_id', 'guest_id', 'item_key'])]
class ServiceReplacement implements ServiceAttributionInterface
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

    /** The item run out. */
    #[ORM\Column(type: Types::STRING, length: 240)]
    private string $itemKey;

    /** The item it is served as; null is without. */
    #[ORM\Column(type: Types::STRING, length: 240, nullable: true)]
    private ?string $withKey;

    #[ORM\Column(type: Types::STRING, length: 240, nullable: true)]
    private ?string $withName;

    /** @var list<string> the plates it changed, so it can be chosen again while they are all at To serve */
    #[ORM\Column(type: Types::JSON)]
    private array $plates;

    /** Whether a bulk choice made it, as it was or as it stood. */
    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $bulk;

    /** Whether the guest chose it, asked at their table (sc-59426), rather than a person for them. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $byGuest;

    #[ORM\Column(type: MillisecondDateTimeType::NAME)]
    private DateTimeImmutable $at;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $by;

    /** @param list<string> $plates */
    public function __construct(MenuCourse $course, Guest $guest, string $itemKey, ?string $withKey, ?string $withName, array $plates, bool $bulk, bool $byGuest, DateTimeImmutable $at, ?User $by)
    {
        $this->id = Uuid::v7();
        $this->event = $course->getEvent();
        $this->course = $course;
        $this->guest = $guest;
        $this->itemKey = $itemKey;
        $this->withKey = $withKey;
        $this->withName = $withName;
        $this->plates = $plates;
        $this->bulk = $bulk;
        $this->byGuest = $byGuest;
        $this->at = $at;
        $this->by = $by;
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

    public function getItemKey(): string
    {
        return $this->itemKey;
    }

    public function getWithKey(): ?string
    {
        return $this->withKey;
    }

    public function getWithName(): ?string
    {
        return $this->withName;
    }

    /** @return list<string> */
    public function getPlates(): array
    {
        return $this->plates;
    }

    public function isBulk(): bool
    {
        return $this->bulk;
    }

    public function isByGuest(): bool
    {
        return $this->byGuest;
    }

    public function getAt(): DateTimeImmutable
    {
        return $this->at;
    }

    public function getBy(): ?User
    {
        return $this->by;
    }

    /** @param list<string> $plates */
    public function chooseAgain(?string $withKey, ?string $withName, array $plates, bool $byGuest, DateTimeImmutable $at, ?User $by): void
    {
        $this->withKey = $withKey;
        $this->withName = $withName;
        $this->plates = $plates;
        $this->bulk = false;
        $this->byGuest = $byGuest;
        $this->at = $at;
        $this->by = $by;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function clearAttribution(): void
    {
        $this->by = null;
    }
}
