<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\CueCorrection;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** The text before one cue (sc-14611), set aside on the number's channel and sent or given back once; with no hold, the page names the cue as uncovered. */
#[ORM\Entity]
#[ORM\Table(name: 'cue_texts')]
#[ORM\UniqueConstraint(name: 'uniq_cue_text_item', columns: ['number_id', 'item_id'])]
class CueText
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: CueTextNumber::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private CueTextNumber $number;

    /** Null once the item is deleted: its hold is then given back by the next sweep. */
    #[ORM\ManyToOne(targetEntity: ScheduleItem::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?ScheduleItem $item;

    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $hold;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $settledAt = null;

    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $sent = false;

    /** What the organiser's changes since the text went have added to its cue's expected start, later plus and earlier minus; an overrun adds nothing (sc-14700). */
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $laterBySeconds = 0;

    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: CueCorrection::class)]
    private ?CueCorrection $correction = null;

    private bool $borrowed = false;

    public function __construct(CueTextNumber $number, ScheduleItem $item, ?Uuid $hold)
    {
        $this->id = Uuid::v7();
        $this->number = $number;
        $this->item = $item;
        $this->hold = $hold;
    }

    /** A cue that gets none: already 10 minutes away or less when it came to be texted for, or with no price to text it at (sc-148721). */
    public static function withoutText(CueTextNumber $number, ScheduleItem $item, DateTimeImmutable $now): self
    {
        $text = new self($number, $item, null);
        $text->settledAt = $now;

        return $text;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getNumber(): CueTextNumber
    {
        return $this->number;
    }

    public function getItem(): ?ScheduleItem
    {
        return $this->item;
    }

    public function getHold(): ?Uuid
    {
        return $this->hold;
    }

    public function isUncovered(): bool
    {
        return null === $this->hold && !$this->sent && null === $this->settledAt;
    }

    public function isOpen(): bool
    {
        return null !== $this->hold && null === $this->settledAt;
    }

    public function wasSent(): bool
    {
        return $this->sent;
    }

    public function sentAt(DateTimeImmutable $at): void
    {
        $this->sent = true;
        $this->settledAt = $at;
        $this->hold = null;
    }

    public function givenBack(DateTimeImmutable $at): void
    {
        $this->settledAt = $at;
        $this->hold = null;
        $this->borrowed = false;
    }

    /** Its hold given back for a moment within one request, to be set aside again or named as having no credits. */
    public function borrow(): void
    {
        $this->hold = null;
        $this->borrowed = true;
    }

    public function isBorrowed(): bool
    {
        return $this->borrowed;
    }

    public function heldAgain(?Uuid $hold): void
    {
        $this->hold = $hold;
        $this->borrowed = false;
    }

    /** Adds one change's shift to the total: the correction falls due once the total is the given amount later or more, and a due one waiting to go is no longer due once it falls back under. */
    public function shifted(int $seconds, int $dueAtSeconds): void
    {
        $this->laterBySeconds += $seconds;

        if (null === $this->correction && $this->laterBySeconds >= $dueAtSeconds) {
            $this->correction = CueCorrection::Due;
        } elseif (CueCorrection::Due === $this->correction && $this->laterBySeconds < $dueAtSeconds) {
            $this->correction = null;
        }
    }

    /** A queued correction the outbox found no longer due when it would have gone: the cue keeps its one correction. */
    public function reopenCorrection(int $dueAtSeconds): void
    {
        $this->correction = $this->laterBySeconds >= $dueAtSeconds ? CueCorrection::Due : null;
    }

    /** The text has yet to go and now gives the start as it stands, so nothing before this needs correcting. */
    public function startMoved(): void
    {
        $this->laterBySeconds = 0;
        $this->correction = null;
    }

    public function getLaterBySeconds(): int
    {
        return $this->laterBySeconds;
    }

    public function getCorrection(): ?CueCorrection
    {
        return $this->correction;
    }

    public function correct(CueCorrection $correction): void
    {
        $this->correction = $correction;
    }
}
