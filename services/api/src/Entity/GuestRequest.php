<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\RequestKind;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** What a guest asked for at a table, raised by staff and owned by one of them (sc-4023). */
#[ORM\Entity]
#[ORM\Table(name: 'guest_requests')]
#[ORM\Index(name: 'idx_guest_request_event', columns: ['event_id'])]
class GuestRequest
{
    public const int WORDS_MAX = 200;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\Column(type: Types::STRING, length: 80)]
    private string $tableKey;

    /** The seat's name on the table, or null for the whole table. */
    #[ORM\Column(type: Types::STRING, length: 40, nullable: true)]
    private ?string $seat;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: RequestKind::class)]
    private RequestKind $kind;

    #[ORM\Column(type: Types::STRING, length: self::WORDS_MAX)]
    private string $words;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $raisedBy;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $openedAt;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $takenBy = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $takenAt = null;

    public function __construct(Event $event, string $tableKey, ?string $seat, RequestKind $kind, string $words, User $raisedBy, DateTimeImmutable $at)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->tableKey = $tableKey;
        $this->seat = $seat;
        $this->kind = $kind;
        $this->words = $words;
        $this->raisedBy = $raisedBy;
        $this->openedAt = $at;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getTableKey(): string
    {
        return $this->tableKey;
    }

    public function getSeat(): ?string
    {
        return $this->seat;
    }

    public function getKind(): RequestKind
    {
        return $this->kind;
    }

    public function getWords(): string
    {
        return $this->words;
    }

    public function getOpenedAt(): DateTimeImmutable
    {
        return $this->openedAt;
    }

    public function getTakenBy(): ?User
    {
        return $this->takenBy;
    }

    public function getTakenAt(): ?DateTimeImmutable
    {
        return $this->takenAt;
    }

    public function take(User $by, DateTimeImmutable $at): void
    {
        $this->takenBy = $by;
        $this->takenAt = $at;
    }
}
