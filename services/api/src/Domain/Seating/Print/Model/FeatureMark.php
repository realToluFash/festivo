<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

use App\Domain\Seating\FeatureGeometry;
use App\Domain\Seating\Print\FeatureChips;
use App\Domain\Seating\Print\InstrumentSans;
use App\Enum\FeatureShape;
use App\Enum\RoomFeatureKind;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** A feature as printed, in points: its centre, its unturned size, the floor it covers turned, and its name's lines. */
final readonly class FeatureMark
{
    /** Half the feature's 1.2 pt edge line, so a name on its feature sits inside the line and never covers it. */
    public const float INSET = 0.6;

    private const float ROUNDING = 1e-9;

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

    /** sc-145401: a mark measured in centimetres, drawn on the paper at the frame's scale and origin. */
    public function onPaper(Frame $fit): self
    {
        return new self($this->kind, $this->lines, $this->shape, $fit->ox + $this->x * $fit->s, $fit->oy + $this->y * $fit->s, $this->w * $fit->s, $this->l * $fit->s, $this->rotation, $this->box->scaled($fit->s)->moved($fit->ox, $fit->oy));
    }

    /** sc-145401: the part of the mark inside the box, as an unturned rectangle. */
    public function cut(Box $inside): self
    {
        return new self($this->kind, $this->lines, FeatureShape::Rectangle, ($inside->x0 + $inside->x1) / 2, ($inside->y0 + $inside->y1) / 2, $inside->x1 - $inside->x0, $inside->y1 - $inside->y0, 0, $inside);
    }

    /** Its name's chip across: the widest line, the chip's sides, and an Exit's sign. */
    public function chipWidth(): float
    {
        $text = 0.0;
        foreach ($this->lines as $line) {
            $text = Math\maxva($text, InstrumentSans::width($line, 12.0));
        }

        return $text + 2 * FeatureChips::PAD + (RoomFeatureKind::Exit === $this->kind ? FeatureChips::EXIT_MARK + 4 : 0.0);
    }

    public function chipHeight(): float
    {
        return Iter\count($this->lines) * FeatureChips::LINE + 3;
    }

    public static function turn(float $x, float $y, float $degrees): Point
    {
        $angle = $degrees * Math\PI / 180;

        return new Point($x * Math\cos($angle) - $y * Math\sin($angle), $x * Math\sin($angle) + $y * Math\cos($angle));
    }

    /** Whether the box sits wholly on the feature, at least INSET in from its outline, whatever its turn. */
    public function holds(Box $box): bool
    {
        foreach ([[$box->x0, $box->y0], [$box->x1, $box->y0], [$box->x1, $box->y1], [$box->x0, $box->y1]] as [$px, $py]) {
            if (!$this->inside(new Point($px, $py), self::INSET)) {
                return false;
            }
        }

        return true;
    }

    /** Whether the point lies on the feature, whatever its turn. */
    public function covers(Point $point): bool
    {
        return $this->inside($point, 0.0);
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

    private function inside(Point $point, float $inset): bool
    {
        $ex = $this->w / 2 - $inset;
        $ey = $this->l / 2 - $inset;

        if ($ex <= 0 || $ey <= 0) {
            return false;
        }

        $local = self::turn($point->x - $this->x, $point->y - $this->y, -$this->rotation);

        if (FeatureShape::Rectangle === $this->shape) {
            return Math\abs($local->x) <= $ex + self::ROUNDING && Math\abs($local->y) <= $ey + self::ROUNDING;
        }

        $a = $this->w / 2;
        $b = $this->l / 2;

        $reach = ($local->x / $a) ** 2 + ($local->y / $b) ** 2;
        if ($inset <= 0.0) {
            return $reach <= 1 + self::ROUNDING;
        }
        if (($local->x / $ex) ** 2 + ($local->y / $ey) ** 2 > 1 + self::ROUNDING) {
            return false;
        }

        return $reach <= (1 - $inset / Math\minva($a, $b)) ** 2 || self::depth($a, $b, $local->x, $local->y) >= $inset - self::ROUNDING;
    }

    /** How far a point inside the ellipse of semi-axes $a and $b lies from its outline, the inner parallel of an ellipse being no ellipse (Eberly's bisection). */
    private static function depth(float $a, float $b, float $x, float $y): float
    {
        [$x, $y] = [Math\abs($x), Math\abs($y)];
        if ($a < $b) {
            [$a, $b, $x, $y] = [$b, $a, $y, $x];
        }

        if (0.0 === $y) {
            $foot = $a * $a - $b * $b;
            if ($x * $a >= $foot) {
                return $a - $x;
            }
            $x0 = $a * $a * $x / $foot;

            return Math\sqrt(($x0 - $x) ** 2 + $b * $b * (1 - ($x0 / $a) ** 2));
        }

        if (0.0 === $x) {
            return $b - $y;
        }

        [$low, $high] = [-$b * $b, 0.0];
        for ($i = 0; $i < 100; ++$i) {
            $t = ($low + $high) / 2;
            if (($a * $x / ($t + $a * $a)) ** 2 + ($b * $y / ($t + $b * $b)) ** 2 > 1) {
                $low = $t;
            } else {
                $high = $t;
            }
        }
        $t = ($low + $high) / 2;

        return Math\sqrt(($a * $a * $x / ($t + $a * $a) - $x) ** 2 + ($b * $b * $y / ($t + $b * $b) - $y) ** 2);
    }
}
