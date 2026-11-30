<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use App\Entity\SeatingFeature;
use App\Enum\FeatureShape;
use Psl\Math;

/** @phpstan-import-type Box from FloorGeometry */
final class FeatureGeometry
{
    public const int LANDING_CLEAR_CM = 30;

    public const int LANDING_STEP_CM = 50;

    /** @return Box the floor it covers, turned: a rectangle's corners, or an oval's extent */
    public static function box(FeatureShape $shape, int $widthCm, int $lengthCm, int $rotation, int $xCm, int $yCm): array
    {
        $angle = $rotation * Math\PI / 180;
        $a = $widthCm / 2;
        $b = $lengthCm / 2;
        $cos = Math\cos($angle);
        $sin = Math\sin($angle);

        if (FeatureShape::Oval === $shape) {
            $halfX = Math\sqrt(($a * $cos) ** 2 + ($b * $sin) ** 2);
            $halfY = Math\sqrt(($a * $sin) ** 2 + ($b * $cos) ** 2);
        } else {
            $halfX = Math\abs($a * $cos) + Math\abs($b * $sin);
            $halfY = Math\abs($a * $sin) + Math\abs($b * $cos);
        }

        return ['x0' => $xCm - $halfX, 'y0' => $yCm - $halfY, 'x1' => $xCm + $halfX, 'y1' => $yCm + $halfY];
    }

    /** @return Box */
    public static function boxOf(SeatingFeature $feature): array
    {
        return self::box($feature->getShape(), $feature->getWidthCm(), $feature->getLengthCm(), $feature->getRotation(), $feature->getXCm(), $feature->getYCm());
    }

    /**
     * @param list<Box> $taken everything already in the room, chairs included
     *
     * @return array{xCm: int, yCm: int, atCentre: bool} the room's centre, or FloorGeometry's nearest free spot to it on the 50 cm grid, 30 cm clear; the centre when the room has none
     */
    public static function landing(FeatureShape $shape, int $widthCm, int $lengthCm, int $roomWidthCm, int $roomLengthCm, array $taken): array
    {
        $centreX = Math\div($roomWidthCm, 2);
        $centreY = Math\div($roomLengthCm, 2);
        $at = static fn (int $x, int $y): array => self::box($shape, $widthCm, $lengthCm, 0, $x, $y);
        $spot = FloorGeometry::nearestFreeSpot($at, $taken, $at, [[$taken, self::LANDING_CLEAR_CM]], $roomWidthCm, $roomLengthCm, $centreX, $centreY, self::LANDING_STEP_CM);

        if (null === $spot) {
            return ['xCm' => $centreX, 'yCm' => $centreY, 'atCentre' => true];
        }

        return ['xCm' => $spot[0], 'yCm' => $spot[1], 'atCentre' => [$centreX, $centreY] === $spot];
    }
}
