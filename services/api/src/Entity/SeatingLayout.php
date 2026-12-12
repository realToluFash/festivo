<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A room kept in the organisation, which an event's plan starts from as a copy (sc-4718). It holds the room alone, never the guests. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'seating_layouts')]
#[ORM\UniqueConstraint(name: 'uniq_seating_layout_name', columns: ['organisation_id', 'name_key'])]
class SeatingLayout
{
    use Timestampable;

    public const int NAME_MAXIMUM = 80;

    public const int PER_ORGANISATION = 50;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    #[ORM\Column(type: Types::STRING, length: 320)]
    private string $name;

    #[ORM\Column(type: Types::STRING, length: 320)]
    private string $nameKey;

    /** @var array<string, mixed> a Room's array */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
    private array $room;

    #[ORM\Column(type: Types::INTEGER)]
    private int $tables;

    /** Usable seats at tables, in rows and single seats (sc-4016). */
    #[ORM\Column(type: Types::INTEGER)]
    private int $seats;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $savedBy;

    /** @param array<string, mixed> $room */
    public function __construct(Organisation $organisation, string $name, string $nameKey, array $room, int $tables, int $seats, ?User $savedBy)
    {
        $this->id = Uuid::v7();
        $this->organisation = $organisation;
        $this->name = $name;
        $this->nameKey = $nameKey;
        $this->room = $room;
        $this->tables = $tables;
        $this->seats = $seats;
        $this->savedBy = $savedBy;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function setName(string $name): void
    {
        $this->name = $name;
    }

    public function getNameKey(): string
    {
        return $this->nameKey;
    }

    public function setNameKey(string $nameKey): void
    {
        $this->nameKey = $nameKey;
    }

    /** @return array<string, mixed> */
    public function getRoom(): array
    {
        return $this->room;
    }

    public function getTables(): int
    {
        return $this->tables;
    }

    public function getSeats(): int
    {
        return $this->seats;
    }

    public function getSavedBy(): ?User
    {
        return $this->savedBy;
    }
}
