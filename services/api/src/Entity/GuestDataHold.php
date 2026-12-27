<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** An event held back from every guest data run until an Owner or an Admin releases it (sc-30194), with who held it, when and why. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'guest_data_holds')]
#[ORM\UniqueConstraint(name: 'uniq_guest_data_hold_event', columns: ['event_id'])]
#[ORM\Index(name: 'idx_guest_data_hold_organisation', columns: ['organisation_id'])]
#[ORM\Index(name: 'idx_guest_data_hold_by', columns: ['held_by_id'])]
class GuestDataHold
{
    use Timestampable;

    public const int REASON_MOST = 500;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $heldBy;

    /** Who held it, as they were named then, so the list still says it once their account is gone. */
    #[ORM\Column(type: Types::STRING, length: 720)]
    private string $heldByName;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $heldAt;

    #[ORM\Column(type: Types::TEXT)]
    private string $reason;

    public function __construct(Event $event, User $heldBy, DateTimeImmutable $heldAt, string $reason)
    {
        $this->id = Uuid::v7();
        $this->organisation = $event->getOrganisation();
        $this->event = $event;
        $this->heldBy = $heldBy;
        $this->heldByName = $heldBy->getName();
        $this->heldAt = $heldAt;
        $this->reason = $reason;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getHeldByName(): string
    {
        return $this->heldByName;
    }

    public function getHeldAt(): DateTimeImmutable
    {
        return $this->heldAt;
    }

    public function getReason(): string
    {
        return $this->reason;
    }
}
