<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** How many plates a waiter's next tray takes at one event (sc-1361): set by the waiter alone, kept for the rest of the event, and 3 until they change it. */
#[ORM\Entity]
#[ORM\Table(name: 'service_plates_per_trip')]
#[ORM\UniqueConstraint(name: 'uniq_plates_per_trip_waiter', columns: ['event_id', 'waiter_id'])]
class PlatesPerTrip
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $waiter;

    #[ORM\Column(type: Types::SMALLINT)]
    private int $plates;

    public function __construct(Event $event, User $waiter, int $plates)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->waiter = $waiter;
        $this->plates = $plates;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getPlates(): int
    {
        return $this->plates;
    }

    public function set(int $plates): void
    {
        $this->plates = $plates;
    }
}
