<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Interfaces\ServiceAttributionInterface;
use App\Doctrine\Type\MillisecondDateTimeType;
use App\Enum\ItemState;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/**
 * One course item's state at its station, the same for every plate that has it (sc-4005). An item with no row is Ready.
 *
 * @phpstan-type RunOutRecord array{at: string, by: ?string, availableAt: ?string, availableBy: ?string}
 * @phpstan-type Standing array{with: ?string, ask: bool, at: string, by: ?string}
 * @phpstan-type StoredStanding array{with: ?string, ask?: bool, at: string, by: ?string}
 */
#[ORM\Entity]
#[ORM\Table(name: 'service_items')]
#[ORM\UniqueConstraint(name: 'uniq_service_item', columns: ['course_id', 'item_key'])]
class ServiceItem implements ServiceAttributionInterface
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

    /** NameNormaliser::key of the item, as sc-34230 tells one item from another. */
    #[ORM\Column(type: Types::STRING, length: 240)]
    private string $itemKey;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: ItemState::class)]
    private ItemState $state = ItemState::Ready;

    #[ORM\Column(type: Types::SMALLINT, nullable: true)]
    private ?int $readyIn = null;

    #[ORM\Column(type: MillisecondDateTimeType::NAME, nullable: true)]
    private ?DateTimeImmutable $changedAt = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $changedBy = null;

    /** When it went from Ready to Preparing: a new time keeps it, so Held up counts from here (sc-4015, sc-34107). */
    #[ORM\Column(type: MillisecondDateTimeType::NAME, nullable: true)]
    private ?DateTimeImmutable $preparingSince = null;

    /** @var list<RunOutRecord> each time it ran out, and when it was marked available again (sc-59384), for How service went (sc-4029) */
    #[ORM\Column(type: Types::JSON, options: ['default' => '[]'])]
    private array $runOuts = [];

    /** @var ?StoredStanding the bulk choice that stands while it is run out: the item key it is served as, or null for without; or each guest asked at their table (sc-59426) */
    #[ORM\Column(type: Types::JSON, nullable: true)]
    private ?array $standing = null;

    /** @var list<string> the guests waiting for a choice on it when a write last looked, so a guest who starts waiting raises the alert again */
    #[ORM\Column(type: Types::JSON, options: ['default' => '[]'])]
    private array $waitingGuests = [];

    #[ORM\Column(type: MillisecondDateTimeType::NAME, nullable: true)]
    private ?DateTimeImmutable $raisedAt = null;

    public function __construct(MenuCourse $course, string $itemKey)
    {
        $this->id = Uuid::v7();
        $this->event = $course->getEvent();
        $this->course = $course;
        $this->itemKey = $itemKey;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getCourse(): MenuCourse
    {
        return $this->course;
    }

    public function getItemKey(): string
    {
        return $this->itemKey;
    }

    public function getState(): ItemState
    {
        return $this->state;
    }

    public function getReadyIn(): ?int
    {
        return $this->readyIn;
    }

    public function getChangedAt(): ?DateTimeImmutable
    {
        return $this->changedAt;
    }

    public function getChangedBy(): ?User
    {
        return $this->changedBy;
    }

    public function getPreparingSince(): ?DateTimeImmutable
    {
        return $this->preparingSince;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    /** @return list<RunOutRecord> */
    public function getRunOuts(): array
    {
        return $this->runOuts;
    }

    /** @return ?RunOutRecord the run out that stands now */
    public function runOut(): ?array
    {
        $last = $this->runOuts[Iter\count($this->runOuts) - 1] ?? null;

        return ItemState::RunOut === $this->state ? $last : null;
    }

    /** @return ?Standing */
    public function getStanding(): ?array
    {
        return ItemState::RunOut !== $this->state || null === $this->standing ? null : [...$this->standing, 'ask' => $this->standing['ask'] ?? false];
    }

    /** @return list<string> */
    public function getWaitingGuests(): array
    {
        return $this->waitingGuests;
    }

    public function getRaisedAt(): ?DateTimeImmutable
    {
        return $this->raisedAt;
    }

    public function markRunOut(DateTimeImmutable $at, User $by): void
    {
        $this->state = ItemState::RunOut;
        $this->readyIn = null;
        $this->preparingSince = null;
        $this->changedAt = $at;
        $this->changedBy = $by;
        $this->standing = null;
        $this->waitingGuests = [];
        $this->raisedAt = $at;
        $this->runOuts[] = ['at' => $at->format(\DATE_RFC3339_EXTENDED), 'by' => $by->getId()->toRfc4122(), 'availableAt' => null, 'availableBy' => null];
    }

    /** Ready again: the run out closes on its record, and its standing choice ends. */
    public function markAvailable(DateTimeImmutable $at, User $by): void
    {
        $last = Iter\count($this->runOuts) - 1;

        if ($last >= 0) {
            $this->runOuts[$last]['availableAt'] = $at->format(\DATE_RFC3339_EXTENDED);
            $this->runOuts[$last]['availableBy'] = $by->getId()->toRfc4122();
        }

        $this->state = ItemState::Ready;
        $this->changedAt = $at;
        $this->changedBy = $by;
        $this->standing = null;
        $this->waitingGuests = [];
        $this->raisedAt = null;
    }

    public function stand(?string $with, bool $ask, DateTimeImmutable $at, User $by): void
    {
        $this->standing = ['with' => $with, 'ask' => $ask, 'at' => $at->format(\DATE_RFC3339_EXTENDED), 'by' => $by->getId()->toRfc4122()];
    }

    public function endStanding(): void
    {
        $this->standing = null;
    }

    /** @param list<string> $guests
     *  @param list<string> $quiet those of them asked at their tables, who raise no alert by starting to wait */
    public function waiting(array $guests, array $quiet, DateTimeImmutable $at): void
    {
        if (Iter\any($guests, fn (string $guest): bool => !Iter\contains($this->waitingGuests, $guest) && !Iter\contains($quiet, $guest))) {
            $this->raisedAt = $at;
        }

        $this->waitingGuests = $guests;
    }

    public function mark(ItemState $state, ?int $readyIn, DateTimeImmutable $at, User $by): void
    {
        $this->preparingSince = ItemState::Preparing !== $state ? null : ($this->preparingSince ?? $at);
        $this->state = $state;
        $this->readyIn = ItemState::Preparing === $state ? $readyIn : null;
        $this->changedAt = $at;
        $this->changedBy = $by;
    }

    /** @return array{state: string, readyIn: ?int, changedAt: ?string, changedBy: ?string, preparingSince: ?string} what undo puts back */
    public function snapshot(): array
    {
        return ['state' => $this->state->value, 'readyIn' => $this->readyIn, 'changedAt' => $this->changedAt?->format(\DATE_RFC3339_EXTENDED), 'changedBy' => $this->changedBy?->getId()->toRfc4122(), 'preparingSince' => $this->preparingSince?->format(\DATE_RFC3339_EXTENDED)];
    }

    /** @param array{state: string, readyIn: ?int, changedAt: ?string, changedBy: ?string, preparingSince?: ?string} $snapshot */
    public function restore(array $snapshot, ?User $changedBy): void
    {
        $since = $snapshot['preparingSince'] ?? null;
        $this->preparingSince = null === $since ? null : new DateTimeImmutable($since);
        $this->state = ItemState::from($snapshot['state']);
        $this->readyIn = $snapshot['readyIn'];
        $this->changedAt = null === $snapshot['changedAt'] ? null : new DateTimeImmutable($snapshot['changedAt']);
        $this->changedBy = $changedBy;
    }

    public function clearAttribution(): void
    {
        $this->changedBy = null;
        $this->runOuts = self::unattributedRunOuts($this->runOuts);
        $this->standing = null === $this->standing ? null : self::unattributedStanding($this->standing);
    }

    /**
     * @param list<RunOutRecord> $runOuts
     *
     * @return list<RunOutRecord>
     */
    public static function unattributedRunOuts(array $runOuts): array
    {
        return Vec\map($runOuts, static fn (array $one): array => [...$one, 'by' => null, 'availableBy' => null]);
    }

    /**
     * @param StoredStanding $standing
     *
     * @return StoredStanding
     */
    public static function unattributedStanding(array $standing): array
    {
        return [...$standing, 'by' => null];
    }
}
