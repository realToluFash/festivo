<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Interfaces\ServiceAttributionInterface;
use App\Enum\RequestKind;
use App\Enum\RequestOutcome;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** What a guest asked for at a table, raised by staff, owned by one of them (sc-4023), and ended Done or Declined with a reason (sc-105569). */
#[ORM\Entity]
#[ORM\Table(name: 'guest_requests')]
#[ORM\Index(name: 'idx_guest_request_event', columns: ['event_id'])]
class GuestRequest implements ServiceAttributionInterface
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

    #[ORM\Column(type: Types::STRING, length: 800)]
    private string $words;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $raisedBy;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $openedAt;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $takenBy = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $takenAt = null;

    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: RequestOutcome::class)]
    private ?RequestOutcome $outcome = null;

    #[ORM\Column(type: Types::STRING, length: 800, nullable: true)]
    private ?string $reason = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $closedBy = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $closedAt = null;

    /** Change a plate's guest, new dish and its variant (sc-105404); null on every other kind. */
    #[ORM\ManyToOne(targetEntity: Guest::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?Guest $plateGuest = null;

    #[ORM\ManyToOne(targetEntity: MenuDish::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?MenuDish $plateDish = null;

    #[ORM\ManyToOne(targetEntity: MenuDishVariant::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?MenuDishVariant $plateVariant = null;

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

    public function changePlate(Guest $guest, MenuDish $dish, ?MenuDishVariant $variant): void
    {
        $this->plateGuest = $guest;
        $this->plateDish = $dish;
        $this->plateVariant = $variant;
    }

    public function getPlateGuest(): ?Guest
    {
        return $this->plateGuest;
    }

    public function getPlateDish(): ?MenuDish
    {
        return $this->plateDish;
    }

    public function getPlateVariant(): ?MenuDishVariant
    {
        return $this->plateVariant;
    }

    public function getOutcome(): ?RequestOutcome
    {
        return $this->outcome;
    }

    public function getReason(): ?string
    {
        return $this->reason;
    }

    public function getClosedBy(): ?User
    {
        return $this->closedBy;
    }

    public function getClosedAt(): ?DateTimeImmutable
    {
        return $this->closedAt;
    }

    public function isClosed(): bool
    {
        return null !== $this->outcome;
    }

    public function finish(User $by, DateTimeImmutable $at): void
    {
        $this->close(RequestOutcome::Done, null, $by, $at);
    }

    public function decline(string $reason, User $by, DateTimeImmutable $at): void
    {
        $this->close(RequestOutcome::Declined, $reason, $by, $at);
    }

    private function close(RequestOutcome $outcome, ?string $reason, User $by, DateTimeImmutable $at): void
    {
        $this->outcome = $outcome;
        $this->reason = $reason;
        $this->closedBy = $by;
        $this->closedAt = $at;
    }

    /** Still taken once whoever took it is erased (sc-207713), so nobody takes it again over its time; one whose taker's account was deleted is free to take. */
    public function isTaken(): bool
    {
        return null !== $this->takenBy || (null !== $this->takenAt && $this->event->isServiceAttributionErased());
    }

    public function clearAttribution(): void
    {
        $this->raisedBy = null;
        $this->takenBy = null;
        $this->closedBy = null;
    }
}
