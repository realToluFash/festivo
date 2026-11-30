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

    /** @param Box $box */
    public static function inside(array $box, int $widthCm, int $lengthCm): bool
    {
        return $box['x0'] >= -0.5 && $box['y0'] >= -0.5 && $box['x1'] <= $widthCm + 0.5 && $box['y1'] <= $lengthCm + 0.5;
    }

    /** @param Box $box */
    public static function cutByShrinking(array $box, int $widthCm, int $lengthCm, int $toWidthCm, int $toLengthCm): bool
    {
        return ($toWidthCm < $widthCm && $box['x1'] > $toWidthCm + 0.5) || ($toLengthCm < $lengthCm && $box['y1'] > $toLengthCm + 0.5);
    }

    /**
     * @param list<Box> $taken everything already in the room, chairs included
     *
     * @return array{xCm: int, yCm: int, atCentre: bool}
     */
    public static function landing(FeatureShape $shape, int $widthCm, int $lengthCm, int $roomWidthCm, int $roomLengthCm, array $taken): array
    {
        $centreX = Math\div($roomWidthCm, 2);
        $centreY = Math\div($roomLengthCm, 2);
        $best = null;
        $bestDistance = 0;
        $last = (int) Math\ceil(Math\maxva($roomWidthCm, $roomLengthCm) / self::LANDING_STEP_CM);

        for ($ring = 0; $ring <= $last; ++$ring) {
            if (null !== $best && $ring * self::LANDING_STEP_CM > Math\sqrt($bestDistance)) {
                break;
            }

            for ($i = -$ring; $i <= $ring; ++$i) {
                for ($j = -$ring; $j <= $ring; ++$j) {
                    if (Math\maxva(Math\abs($i), Math\abs($j)) !== $ring) {
                        continue;
                    }

                    $dx = $i * self::LANDING_STEP_CM;
                    $dy = $j * self::LANDING_STEP_CM;
                    $distance = $dx ** 2 + $dy ** 2;

                    if (null !== $best && [$distance, $dy, $dx] >= [$bestDistance, $best[1] - $centreY, $best[0] - $centreX]) {
                        continue;
                    }

                    $box = self::box($shape, $widthCm, $lengthCm, 0, $centreX + $dx, $centreY + $dy);

                    if (self::inside($box, $roomWidthCm, $roomLengthCm) && !self::nearAny($box, $taken)) {
                        $best = [$centreX + $dx, $centreY + $dy];
                        $bestDistance = $distance;
                    }
                }
            }
        }

        if (null === $best) {
            return ['xCm' => $centreX, 'yCm' => $centreY, 'atCentre' => true];
        }

        return ['xCm' => $best[0], 'yCm' => $best[1], 'atCentre' => 0 === $bestDistance];
    }

    /**
     * @param Box       $box
     * @param list<Box> $taken
     */
    private static function nearAny(array $box, array $taken): bool
    {
        $clear = self::LANDING_CLEAR_CM;

        foreach ($taken as $theirs) {
            if ($box['x0'] < $theirs['x1'] + $clear && $theirs['x0'] < $box['x1'] + $clear && $box['y0'] < $theirs['y1'] + $clear && $theirs['y0'] < $box['y1'] + $clear) {
                return true;
            }
        }

        return false;
    }
}
