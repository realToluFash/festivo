<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** The photo an organiser chose for an event (sc-3590). No row is the type's default cover. Kept off Event so a new cover does not move the event's ETag. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'event_covers')]
class EventCover
{
    use Timestampable;

    public const int DESCRIPTION_MAXIMUM = 250;

    #[ORM\Id]
    #[ORM\OneToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    /** The published sizes sit under it, at `<photoKey>/<size>.webp`. */
    #[ORM\Column(type: Types::STRING, length: 200)]
    private string $photoKey;

    /** How far down the photo the 16:9 frame sits, 0 the top and 100 the bottom. */
    #[ORM\Column(type: Types::SMALLINT)]
    private int $position;

    #[ORM\Column(type: Types::STRING, length: 1000, nullable: true)]
    private ?string $description;

    /** The largest stored copy's, in pixels; null on a cover saved before sc-203585 until it is measured. */
    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $width = null;

    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $height = null;

    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $guestsCanOpen = false;

    /** The event's start, in UTC, end and venue when the photo was saved, or at the first opt-in on a cover that kept none; a null start is none kept. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $savedStartsAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $savedEndsAt = null;

    #[ORM\Column(type: Types::STRING, length: 480, nullable: true)]
    private ?string $savedVenueName = null;

    #[ORM\Column(type: Types::STRING, length: 1200, nullable: true)]
    private ?string $savedVenueAddress = null;

    public function __construct(Event $event, string $photoKey, int $position, ?string $description)
    {
        $this->event = $event;
        $this->photoKey = $photoKey;
        $this->position = $position;
        $this->description = $description;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getPhotoKey(): string
    {
        return $this->photoKey;
    }

    public function getPosition(): int
    {
        return $this->position;
    }

    public function getDescription(): ?string
    {
        return $this->description;
    }

    public function setPhotoKey(string $photoKey): void
    {
        $this->photoKey = $photoKey;
    }

    public function setPosition(int $position): void
    {
        $this->position = $position;
    }

    public function setDescription(?string $description): void
    {
        $this->description = $description;
    }

    public function getWidth(): ?int
    {
        return $this->width;
    }

    public function getHeight(): ?int
    {
        return $this->height;
    }

    public function setSize(?int $width, ?int $height): void
    {
        $this->width = $width;
        $this->height = $height;
    }

    public function guestsCanOpen(): bool
    {
        return $this->guestsCanOpen;
    }

    public function setGuestsCanOpen(bool $guestsCanOpen): void
    {
        $this->guestsCanOpen = $guestsCanOpen;
    }

    public function getSavedStartsAt(): ?DateTimeImmutable
    {
        return $this->savedStartsAt;
    }

    public function getSavedEndsAt(): ?DateTimeImmutable
    {
        return $this->savedEndsAt;
    }

    public function getSavedVenueName(): ?string
    {
        return $this->savedVenueName;
    }

    public function getSavedVenueAddress(): ?string
    {
        return $this->savedVenueAddress;
    }

    public function setSavedDetails(DateTimeImmutable $startsAt, DateTimeImmutable $endsAt, ?string $venueName, ?string $venueAddress): void
    {
        $this->savedStartsAt = $startsAt;
        $this->savedEndsAt = $endsAt;
        $this->savedVenueName = $venueName;
        $this->savedVenueAddress = $venueAddress;
    }
}
