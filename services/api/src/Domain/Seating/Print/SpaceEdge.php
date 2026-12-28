<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use Psl\Math;
use Psl\Str;

/** An empty wheelchair space's dashed edge on the printed Floor plan (sc-126590): a 1 pt ink line round its rounded square, 2 pt dashes on 1.5 pt gaps stretched by one factor until a whole number of them goes exactly once round. */
final readonly class SpaceEdge
{
    public const float LINE = 1.0;

    public const float DASH = 2.0;

    public const float GAP = 1.5;

    /** The corner's radius on the square's outer edge, as a share of its side: the design's 17.5%, as the taken space's fill is rounded (sc-131914). */
    public const float RADIUS = 0.175;

    private const int FEWEST = 4;

    /** @return array{int, float, float} how many dashes go round a space $side pt across, and each dash and gap as stretched */
    public static function dashes(float $side): array
    {
        $length = self::length($side);
        $count = Math\maxva(self::FEWEST, (int) Math\round($length / (self::DASH + self::GAP)));
        $stretch = $length / ($count * (self::DASH + self::GAP));

        return [$count, self::DASH * $stretch, self::GAP * $stretch];
    }

    /** The length of the line's middle once round the square. */
    public static function length(float $side): float
    {
        $radius = self::radius($side);

        return 4 * ($side - self::LINE - 2 * $radius) + 2 * Math\PI * $radius;
    }

    /** The edge drawn on a square $side pt across, starting at the top side's straight, as the background a space's box stretches to its size. */
    public static function svg(float $side): string
    {
        $r = self::radius($side);
        $near = self::LINE / 2;
        $far = $side - $near;
        $bendNear = $near + $r;
        $bendFar = $far - $r;
        [, $dash, $gap] = self::dashes($side);
        $arc = 'A' . self::n($r) . ' ' . self::n($r) . ' 0 0 1 ';
        $path = 'M' . self::n($bendNear) . ' ' . self::n($near)
            . 'H' . self::n($bendFar) . $arc . self::n($far) . ' ' . self::n($bendNear)
            . 'V' . self::n($bendFar) . $arc . self::n($bendFar) . ' ' . self::n($far)
            . 'H' . self::n($bendNear) . $arc . self::n($near) . ' ' . self::n($bendFar)
            . 'V' . self::n($bendNear) . $arc . self::n($bendNear) . ' ' . self::n($near) . 'Z';

        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' . self::n($side) . ' ' . self::n($side) . '"><path d="' . $path . '" fill="none" stroke="#000" stroke-width="' . self::n(self::LINE) . '" stroke-dasharray="' . self::n($dash) . ' ' . self::n($gap) . '"/></svg>';
    }

    private static function radius(float $side): float
    {
        return Math\maxva(0.0, self::RADIUS * $side - self::LINE / 2);
    }

    private static function n(float $value): string
    {
        return Str\format_number($value, 4, '.', '');
    }
}
