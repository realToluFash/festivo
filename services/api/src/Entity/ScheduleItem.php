<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** One item of an event's running order: a real start, a length, a place and an owner (sc-3893). Its start is the wall-clock time in the event's zone, as the event's own is (docs/architecture/database.md). */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'schedule_items')]
#[ORM\Index(name: 'idx_schedule_item_start', columns: ['event_id', 'starts_at'])]
class ScheduleItem
{
    use Timestampable;

    public const int TITLE_MAXIMUM = 120;

    public const int OWNER_NAME_MAXIMUM = 120;

    public const int OWNER_ROLE_MAXIMUM = 40;

    public const int NOTE_MAXIMUM = 500;

    public const int PLACE_MAXIMUM = 60;

    public const int LENGTH_MAXIMUM = 720;

    public const int PER_EVENT_MAXIMUM = 200;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\Column(type: Types::STRING, length: 480)]
    private string $title;

    /** Wall-clock, stored as if UTC; read only with the event's zone. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $startsAt;

    #[ORM\Column(type: Types::SMALLINT, nullable: true)]
    private ?int $lengthMinutes = null;

    /** Null is the event's one track, Main. */
    #[ORM\Column(type: Types::STRING, length: 240, nullable: true)]
    private ?string $place = null;

    #[ORM\Column(type: Types::STRING, length: 480, nullable: true)]
    private ?string $ownerName = null;

    #[ORM\Column(type: Types::STRING, length: 160, nullable: true)]
    private ?string $ownerRole = null;

    #[ORM\Column(type: Types::STRING, length: 2000, nullable: true)]
    private ?string $note = null;

    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $fixedTime = false;

    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $showToGuests = false;

    /** The moment it was marked started, in UTC; its planned start never moves with it (sc-1404). */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $startedAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $endedAt = null;

    /** Marked as not happening; it takes no time and has no start or end (sc-3895). */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $skipped = false;

    /** The menu course this item is (sc-3898): one at most, and a course is on one item at most. */
    #[ORM\OneToOne(targetEntity: MenuCourse::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?MenuCourse $course = null;

    /** Set when its course was removed from the menu, until a planner dismisses it, saves the item or deletes it. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $courseRemovedAt = null;

    /** Its place among the items on its track with the same planned start, as Move put them (sc-3894); ties after that go by id, which keeps the order of items added before Move existed. */
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $tieOrder = 0;

    /** Who last changed it, named in a colleague's refused save. */
    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $changedBy;

    /** Moved by Doctrine on every update; the item's ETag. */
    #[ORM\Version]
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 1])]
    private int $version = 1;

    public function __construct(Event $event, string $title, DateTimeImmutable $startsAt, ?User $changedBy)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->title = $title;
        $this->startsAt = $startsAt;
        $this->setChangedBy($changedBy);
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getTitle(): string
    {
        return $this->title;
    }

    public function getStartsAt(): DateTimeImmutable
    {
        return $this->startsAt;
    }

    public function getLengthMinutes(): ?int
    {
        return $this->lengthMinutes;
    }

    public function getPlace(): ?string
    {
        return $this->place;
    }

    public function getOwnerName(): ?string
    {
        return $this->ownerName;
    }

    public function getOwnerRole(): ?string
    {
        return $this->ownerRole;
    }

    public function getNote(): ?string
    {
        return $this->note;
    }

    public function isFixedTime(): bool
    {
        return $this->fixedTime;
    }

    public function isShownToGuests(): bool
    {
        return $this->showToGuests;
    }

    public function getStartedAt(): ?DateTimeImmutable
    {
        return $this->startedAt;
    }

    public function getEndedAt(): ?DateTimeImmutable
    {
        return $this->endedAt;
    }

    /** Written only by replaying the item's presses (sc-3895). */
    public function setStartedAt(?DateTimeImmutable $startedAt): void
    {
        if (!self::sameInstant($this->startedAt, $startedAt)) {
            $this->startedAt = $startedAt;
        }
    }

    public function setEndedAt(?DateTimeImmutable $endedAt): void
    {
        if (!self::sameInstant($this->endedAt, $endedAt)) {
            $this->endedAt = $endedAt;
        }
    }

    public function isSkipped(): bool
    {
        return $this->skipped;
    }

    public function setSkipped(bool $skipped): void
    {
        $this->skipped = $skipped;
    }

    /** Nobody, once the event's staffing was erased (sc-206777). */
    public function setChangedBy(?User $changedBy): void
    {
        $this->changedBy = $this->event->isStaffingErased() ? null : $changedBy;
    }

    public function getChangedBy(): ?User
    {
        return $this->changedBy;
    }

    public function getCourse(): ?MenuCourse
    {
        return $this->course;
    }

    public function linkCourse(?MenuCourse $course): void
    {
        $this->course = $course;
        $this->courseRemovedAt = null;
    }

    public function getCourseRemovedAt(): ?DateTimeImmutable
    {
        return $this->courseRemovedAt;
    }

    public function courseWasRemoved(DateTimeImmutable $at): void
    {
        $this->course = null;
        $this->courseRemovedAt = $at;
    }

    public function dismissCourseNotice(): void
    {
        $this->courseRemovedAt = null;
    }

    public function getVersion(): int
    {
        return $this->version;
    }

    public function describe(string $title, DateTimeImmutable $startsAt, ?int $lengthMinutes, ?string $place, ?string $ownerName, ?string $ownerRole, ?string $note, bool $fixedTime, bool $showToGuests, ?User $by): void
    {
        $this->title = $title;
        $this->startsAt = $startsAt;
        $this->lengthMinutes = $lengthMinutes;
        $this->place = $place;
        $this->ownerName = $ownerName;
        $this->ownerRole = $ownerRole;
        $this->note = $note;
        $this->fixedTime = $fixedTime;
        $this->showToGuests = $showToGuests;
        $this->setChangedBy($by);
    }

    public function getTieOrder(): int
    {
        return $this->tieOrder;
    }

    public function placeAmongTies(int $tieOrder): void
    {
        $this->tieOrder = $tieOrder;
    }

    /** A planned start changed on its own, as Move and its Undo change it (sc-3894). */
    public function plan(DateTimeImmutable $startsAt, ?User $by): void
    {
        $this->startsAt = $startsAt;
        $this->setChangedBy($by);
    }

    /** Doctrine takes another instance as a change even at the same instant, and that would bump the version of an item a press left as it was (sc-83209). */
    private static function sameInstant(?DateTimeImmutable $one, ?DateTimeImmutable $other): bool
    {
        return $one?->format('U.u') === $other?->format('U.u');
    }
}
