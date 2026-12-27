<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Interfaces\ServiceAttributionInterface;
use App\Doctrine\Type\MillisecondDateTimeType;
use App\Enum\AskEnd;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A guest asked at their table what they have in place of an item run out (sc-59426): asked until it ends. */
#[ORM\Entity]
#[ORM\Table(name: 'service_asks')]
#[ORM\Index(name: 'idx_service_ask_event', columns: ['event_id'])]
#[ORM\UniqueConstraint(name: 'uniq_service_ask', columns: ['course_id', 'guest_id', 'item_key', 'run_out_at'])]
class ServiceAsk implements ServiceAttributionInterface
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

    #[ORM\Column(type: Types::STRING, length: 240)]
    private string $itemKey;

    /** When the run out it belongs to began, so a later run out of the item counts afresh. */
    #[ORM\Column(type: MillisecondDateTimeType::NAME)]
    private DateTimeImmutable $runOutAt;

    #[ORM\Column(type: MillisecondDateTimeType::NAME)]
    private DateTimeImmutable $askedAt;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $askedBy;

    #[ORM\Column(type: MillisecondDateTimeType::NAME, nullable: true)]
    private ?DateTimeImmutable $endedAt = null;

    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: AskEnd::class)]
    private ?AskEnd $ended = null;

    public function __construct(ServiceItem $item, Guest $guest, DateTimeImmutable $runOutAt, DateTimeImmutable $askedAt, ?User $askedBy)
    {
        $this->id = Uuid::v7();
        $this->event = $item->getEvent();
        $this->course = $item->getCourse();
        $this->guest = $guest;
        $this->itemKey = $item->getItemKey();
        $this->runOutAt = $runOutAt;
        $this->askedAt = $askedAt;
        $this->askedBy = $askedBy;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getGuest(): Guest
    {
        return $this->guest;
    }

    public function getItemKey(): string
    {
        return $this->itemKey;
    }

    public function getRunOutAt(): DateTimeImmutable
    {
        return $this->runOutAt;
    }

    public function getAskedAt(): DateTimeImmutable
    {
        return $this->askedAt;
    }

    public function getAskedBy(): ?User
    {
        return $this->askedBy;
    }

    public function getEndedAt(): ?DateTimeImmutable
    {
        return $this->endedAt;
    }

    public function getEnded(): ?AskEnd
    {
        return $this->ended;
    }

    public function isOpen(): bool
    {
        return null === $this->ended;
    }

    public function end(AskEnd $how, DateTimeImmutable $at): void
    {
        $this->ended = $how;
        $this->endedAt = $at;
    }

    public function reopen(DateTimeImmutable $at, ?User $by): void
    {
        $this->askedAt = $at;
        $this->askedBy = $by;
        $this->ended = null;
        $this->endedAt = null;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function clearAttribution(): void
    {
        $this->askedBy = null;
    }
}
