<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\FeatureShape;
use App\Enum\RoomFeatureKind;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A stage, dance floor, bar, exit, pillar or named area in the room (sc-4010): it holds nobody. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'seating_features')]
class SeatingFeature
{
    use Timestampable;

    public const int NAME_MAXIMUM = 40;

    public const int SIZE_MINIMUM_CM = 30;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: SeatingPlan::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private SeatingPlan $plan;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: RoomFeatureKind::class)]
    private RoomFeatureKind $kind;

    #[ORM\Column(type: Types::STRING, length: 160, nullable: true)]
    private ?string $name;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: FeatureShape::class)]
    private FeatureShape $shape;

    #[ORM\Column(type: Types::INTEGER)]
    private int $widthCm;

    #[ORM\Column(type: Types::INTEGER)]
    private int $lengthCm;

    /** Degrees clockwise, in 15° steps. */
    #[ORM\Column(type: Types::SMALLINT)]
    private int $rotation = 0;

    /** The feature's centre from the room's top left corner. */
    #[ORM\Column(type: Types::INTEGER)]
    private int $xCm;

    #[ORM\Column(type: Types::INTEGER)]
    private int $yCm;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $changedBy;

    /** Moved by Doctrine on every update; the feature's ETag. */
    #[ORM\Version]
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 1])]
    private int $version = 1;

    public function __construct(SeatingPlan $plan, RoomFeatureKind $kind, ?string $name, FeatureShape $shape, int $widthCm, int $lengthCm, int $xCm, int $yCm, ?User $changedBy)
    {
        $this->id = Uuid::v7();
        $this->plan = $plan;
        $this->kind = $kind;
        $this->name = $name;
        $this->shape = $shape;
        $this->widthCm = $widthCm;
        $this->lengthCm = $lengthCm;
        $this->xCm = $xCm;
        $this->yCm = $yCm;
        $this->changedBy = $changedBy;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getPlan(): SeatingPlan
    {
        return $this->plan;
    }

    public function getKind(): RoomFeatureKind
    {
        return $this->kind;
    }

    public function getName(): ?string
    {
        return $this->name;
    }

    public function setName(?string $name): void
    {
        $this->name = $name;
    }

    public function getShape(): FeatureShape
    {
        return $this->shape;
    }

    public function setShape(FeatureShape $shape): void
    {
        $this->shape = $shape;
    }

    public function getWidthCm(): int
    {
        return $this->widthCm;
    }

    public function setWidthCm(int $widthCm): void
    {
        $this->widthCm = $widthCm;
    }

    public function getLengthCm(): int
    {
        return $this->lengthCm;
    }

    public function setLengthCm(int $lengthCm): void
    {
        $this->lengthCm = $lengthCm;
    }

    public function getRotation(): int
    {
        return $this->rotation;
    }

    public function setRotation(int $rotation): void
    {
        $this->rotation = $rotation;
    }

    public function getXCm(): int
    {
        return $this->xCm;
    }

    public function setXCm(int $xCm): void
    {
        $this->xCm = $xCm;
    }

    public function getYCm(): int
    {
        return $this->yCm;
    }

    public function setYCm(int $yCm): void
    {
        $this->yCm = $yCm;
    }

    public function getChangedBy(): ?User
    {
        return $this->changedBy;
    }

    public function setChangedBy(?User $changedBy): void
    {
        $this->changedBy = $changedBy;
    }

    public function getVersion(): int
    {
        return $this->version;
    }
}
