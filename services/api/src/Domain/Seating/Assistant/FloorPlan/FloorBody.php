<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use App\Domain\Seating\FloorGeometry;
use App\Entity\SeatingFeature;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingTable;
use App\Enum\FeatureShape;
use App\Enum\TableShape;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** The floor one thing covers, chairs included, as a circle or a turned rectangle, so tables set in staggered rows are not taken for overlapping by the boxes round them. */
final readonly class FloorBody
{
    /** What two may share before they overlap, for the rounding of a plan read to whole centimetres. */
    private const float SLACK_CM = 1.0;

    private function __construct(
        public float $x,
        public float $y,
        private float $halfWidth,
        private float $halfLength,
        private int $rotation,
        private bool $circle,
    ) {
    }

    public static function table(TableShape $shape, int $widthCm, int $lengthCm, int $endSeats, int $rotation, int $xCm, int $yCm): self
    {
        [$halfWidth, $halfLength] = FloorGeometry::extent($shape, $widthCm, $lengthCm, $endSeats);

        return new self($xCm, $yCm, $halfWidth, $halfLength, $rotation, $shape->isRound());
    }

    public static function feature(FeatureShape $shape, int $widthCm, int $lengthCm, int $rotation, int $xCm, int $yCm): self
    {
        return new self($xCm, $yCm, $widthCm / 2, $lengthCm / 2, $rotation, FeatureShape::Oval === $shape && $widthCm === $lengthCm);
    }

    public static function of(SeatingTable|SeatingRow|SeatingSeat|SeatingFeature $item): self
    {
        return match (true) {
            $item instanceof SeatingTable => self::table($item->getShape(), $item->getWidthCm(), $item->getLengthCm(), $item->getEndSeats(), $item->getRotation(), $item->getXCm(), $item->getYCm()),
            $item instanceof SeatingFeature => self::feature($item->getShape(), $item->getWidthCm(), $item->getLengthCm(), $item->getRotation(), $item->getXCm(), $item->getYCm()),
            $item instanceof SeatingRow => new self($item->getXCm(), $item->getYCm(), ...[...FloorGeometry::rowExtent($item->getSeats(), $item->getSpacingCm()), $item->getRotation(), false]),
            default => new self($item->getXCm(), $item->getYCm(), FloorGeometry::CHAIR_RADIUS_CM, FloorGeometry::CHAIR_RADIUS_CM, 0, true),
        };
    }

    public function at(int $xCm, int $yCm): self
    {
        return new self($xCm, $yCm, $this->halfWidth, $this->halfLength, $this->rotation, $this->circle);
    }

    /** @return array{x0: float, y0: float, x1: float, y1: float} */
    public function box(): array
    {
        [$halfX, $halfY] = $this->circle ? [$this->halfWidth, $this->halfWidth] : [$this->reach(1.0, 0.0), $this->reach(0.0, 1.0)];

        return ['x0' => $this->x - $halfX, 'y0' => $this->y - $halfY, 'x1' => $this->x + $halfX, 'y1' => $this->y + $halfY];
    }

    public function overlaps(self $other): bool
    {
        if ($this->circle && $other->circle) {
            return Math\sqrt(($this->x - $other->x) ** 2 + ($this->y - $other->y) ** 2) < $this->halfWidth + $other->halfWidth - self::SLACK_CM;
        }

        $axes = [...$this->axes(), ...$other->axes(), ...$this->towards($other), ...$other->towards($this)];

        return Iter\all($axes, fn (array $axis): bool => Math\abs(($other->x - $this->x) * $axis[0] + ($other->y - $this->y) * $axis[1]) < $this->reach(...$axis) + $other->reach(...$axis) - self::SLACK_CM);
    }

    /** @return list<array{float, float}> the two directions its sides face; a circle's come from the rectangle beside it */
    private function axes(): array
    {
        if ($this->circle) {
            return [];
        }

        $angle = $this->rotation * Math\PI / 180;

        return [[Math\cos($angle), Math\sin($angle)], [-Math\sin($angle), Math\cos($angle)]];
    }

    /** @return list<array{float, float}> from a circle to the nearest corner of the rectangle beside it */
    private function towards(self $rectangle): array
    {
        if (!$this->circle || $rectangle->circle) {
            return [];
        }

        [$across, $along] = $rectangle->axes();
        $corners = [];

        foreach ([-1, 1] as $a) {
            foreach ([-1, 1] as $b) {
                $corners[] = [
                    $rectangle->x + $a * $rectangle->halfWidth * $across[0] + $b * $rectangle->halfLength * $along[0] - $this->x,
                    $rectangle->y + $a * $rectangle->halfWidth * $across[1] + $b * $rectangle->halfLength * $along[1] - $this->y,
                ];
            }
        }

        $nearest = Vec\sort($corners, static fn (array $one, array $two): int => $one[0] ** 2 + $one[1] ** 2 <=> $two[0] ** 2 + $two[1] ** 2)[0];
        $length = Math\sqrt($nearest[0] ** 2 + $nearest[1] ** 2);

        return $length > 0.0 ? [[$nearest[0] / $length, $nearest[1] / $length]] : [];
    }

    private function reach(float $x, float $y): float
    {
        if ($this->circle) {
            return $this->halfWidth;
        }

        [$across, $along] = $this->axes();

        return Math\abs($x * $across[0] + $y * $across[1]) * $this->halfWidth + Math\abs($x * $along[0] + $y * $along[1]) * $this->halfLength;
    }
}
