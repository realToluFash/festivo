<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

use App\Domain\Seating\FeatureGeometry;
use App\Enum\FeatureShape;
use App\Enum\RoomFeatureKind;
use Psl\Math;
use Psl\Vec;

/** A feature as printed, in points: its centre, its unturned size, the floor it covers turned, and its name's lines. */
final readonly class FeatureMark
{
    /** @param list<string> $lines */
    public function __construct(
        public RoomFeatureKind $kind,
        public array $lines,
        public FeatureShape $shape,
        public float $x,
        public float $y,
        public float $w,
        public float $l,
        public int $rotation,
        public Box $box,
    ) {
    }

    /** @param list<string> $lines */
    public static function fromCm(RoomFeatureKind $kind, array $lines, FeatureShape $shape, int $xCm, int $yCm, int $widthCm, int $lengthCm, int $rotation, float $pt): self
    {
        $box = Box::of(FeatureGeometry::box($shape, $widthCm, $lengthCm, $rotation, $xCm, $yCm))->scaled($pt);

        return new self($kind, $lines, $shape, $xCm * $pt, $yCm * $pt, $widthCm * $pt, $lengthCm * $pt, $rotation, $box);
    }

    public static function turn(float $x, float $y, float $degrees): Point
    {
        $angle = $degrees * Math\PI / 180;

        return new Point($x * Math\cos($angle) - $y * Math\sin($angle), $x * Math\sin($angle) + $y * Math\cos($angle));
    }

    /** Whether the box sits wholly on the feature, a point in from its edge, whatever its turn. */
    public function holds(Box $box): bool
    {
        $ex = $this->w / 2 - 1.0;
        $ey = $this->l / 2 - 1.0;

        if ($ex <= 0 || $ey <= 0) {
            return false;
        }

        foreach ([[$box->x0, $box->y0], [$box->x1, $box->y0], [$box->x1, $box->y1], [$box->x0, $box->y1]] as [$px, $py]) {
            $local = self::turn($px - $this->x, $py - $this->y, -$this->rotation);
            $inside = FeatureShape::Oval === $this->shape
                ? ($local->x / $ex) ** 2 + ($local->y / $ey) ** 2 <= 1
                : Math\abs($local->x) <= $ex && Math\abs($local->y) <= $ey;
            if (!$inside) {
                return false;
            }
        }

        return true;
    }

    /** Whether the point lies on the feature, whatever its turn. */
    public function covers(Point $point): bool
    {
        $local = self::turn($point->x - $this->x, $point->y - $this->y, -$this->rotation);
        $ex = $this->w / 2;
        $ey = $this->l / 2;

        if ($ex <= 0 || $ey <= 0) {
            return false;
        }

        return FeatureShape::Oval === $this->shape
            ? ($local->x / $ex) ** 2 + ($local->y / $ey) ** 2 <= 1
            : Math\abs($local->x) <= $ex && Math\abs($local->y) <= $ey;
    }

    /** A unit step along the long side, turned. */
    public function along(): Point
    {
        return $this->w >= $this->l ? self::turn(1.0, 0.0, $this->rotation) : self::turn(0.0, 1.0, $this->rotation);
    }

    public function halfLength(): float
    {
        return Math\maxva($this->w, $this->l) / 2;
    }

    /** @return list<Point> the edge, turned: a rectangle's four corners, an oval's 48 */
    public function outline(): array
    {
        $a = $this->w / 2;
        $b = $this->l / 2;
        $local = FeatureShape::Oval === $this->shape
            ? Vec\map(Vec\range(0, 47), static fn (int $i): array => [$a * Math\cos($i * Math\PI / 24), $b * Math\sin($i * Math\PI / 24)])
            : [[-$a, -$b], [$a, -$b], [$a, $b], [-$a, $b]];

        return Vec\map($local, function (array $p): Point {
            $turned = self::turn($p[0], $p[1], $this->rotation);

            return new Point($this->x + $turned->x, $this->y + $turned->y);
        });
    }
}
