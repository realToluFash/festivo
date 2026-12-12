<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** The reference one conversation gave a guest, so the model reads `g7` and never a name, and the same guest stays `g7` for every turn of it (sc-3984). Erased with the conversation's text. */
#[ORM\Entity]
#[ORM\Table(name: 'assistant_guest_references')]
#[ORM\UniqueConstraint(name: 'uniq_assistant_guest_reference', columns: ['user_id', 'session_id', 'reference'])]
#[ORM\UniqueConstraint(name: 'uniq_assistant_guest_reference_guest', columns: ['user_id', 'session_id', 'guest_id'])]
#[ORM\Index(name: 'idx_assistant_guest_reference_created', columns: ['created_at'])]
#[ORM\Index(name: 'idx_assistant_guest_reference_organisation', columns: ['organisation_id'])]
#[ORM\Index(name: 'idx_assistant_guest_reference_event', columns: ['event_id'])]
class AssistantGuestReference
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\Column(type: 'uuid')]
    private Uuid $userId;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $sessionId;

    #[ORM\Column(type: Types::STRING, length: 16)]
    private string $reference;

    /** Bare ids, as on an interaction: the row outlives the guest it named. */
    #[ORM\Column(type: 'uuid')]
    private Uuid $guestId;

    #[ORM\Column(type: 'uuid')]
    private Uuid $eventId;

    #[ORM\Column(type: 'uuid')]
    private Uuid $organisationId;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $createdAt;

    public function __construct(Uuid $userId, string $sessionId, string $reference, Uuid $guestId, Uuid $eventId, Uuid $organisationId, DateTimeImmutable $createdAt)
    {
        $this->id = Uuid::v7();
        $this->userId = $userId;
        $this->sessionId = $sessionId;
        $this->reference = $reference;
        $this->guestId = $guestId;
        $this->eventId = $eventId;
        $this->organisationId = $organisationId;
        $this->createdAt = $createdAt;
    }

    public function getReference(): string
    {
        return $this->reference;
    }

    public function getGuestId(): Uuid
    {
        return $this->guestId;
    }

    public function getEventId(): Uuid
    {
        return $this->eventId;
    }
}
