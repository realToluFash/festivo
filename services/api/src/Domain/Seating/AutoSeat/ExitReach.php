<?php

declare(strict_types=1);

namespace App\Domain\Seating\AutoSeat;

use App\Entity\SeatingFeature;
use App\Entity\SeatingTable;
use App\Enum\FeatureShape;
use App\Enum\RoomFeatureKind;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** @phpstan-type Point array{0: float, 1: float} */
final class ExitReach
{
    public const int NEAR_EXIT_CM = 500;

    /** @param list<SeatingFeature> $features */
    public static function near(SeatingTable $table, array $features): bool
    {
        $top = self::tableTop($table);

        return Iter\any(
            $features,
            static fn (SeatingFeature $one): bool => RoomFeatureKind::Exit === $one->getKind() && self::gap($top, self::outline($one)) <= self::NEAR_EXIT_CM,
        );
    }

    /** @return list<Point> */
    private static function tableTop(SeatingTable $table): array
    {
        if ($table->getShape()->isRound()) {
            return self::placed(self::ellipse($table->getWidthCm() / 2, $table->getWidthCm() / 2, 32), 0, $table->getXCm(), $table->getYCm());
        }

        return self::placed(self::rectangle($table->getWidthCm() / 2, $table->getLengthCm() / 2), $table->getRotation(), $table->getXCm(), $table->getYCm());
    }

    /** @return list<Point> */
    private static function outline(SeatingFeature $feature): array
    {
        $ex = $feature->getWidthCm() / 2;
        $ey = $feature->getLengthCm() / 2;
        $local = FeatureShape::Oval === $feature->getShape() ? self::ellipse($ex, $ey, 36) : self::rectangle($ex, $ey);

        return self::placed($local, $feature->getRotation(), $feature->getXCm(), $feature->getYCm());
    }

    /** @return list<Point> */
    private static function ellipse(float $ex, float $ey, int $points): array
    {
        return Vec\map(Vec\range(0, $points - 1), static function (int $i) use ($ex, $ey, $points): array {
            $angle = $i * 2 * Math\PI / $points;

            return [$ex * Math\cos($angle), $ey * Math\sin($angle)];
        });
    }

    /** @return list<Point> */
    private static function rectangle(float $ex, float $ey): array
    {
        return [[-$ex, -$ey], [$ex, -$ey], [$ex, $ey], [-$ex, $ey]];
    }

    /**
     * @param list<Point> $local
     *
     * @return list<Point>
     */
    private static function placed(array $local, int $degrees, int $x, int $y): array
    {
        $angle = $degrees * Math\PI / 180;
        $cos = Math\cos($angle);
        $sin = Math\sin($angle);

        return Vec\map($local, static fn (array $p): array => [$x + $p[0] * $cos - $p[1] * $sin, $y + $p[0] * $sin + $p[1] * $cos]);
    }

    /**
     * @param list<Point> $a
     * @param list<Point> $b
     */
    private static function gap(array $a, array $b): float
    {
        if (Iter\any($a, static fn (array $p): bool => self::holds($b, $p)) || Iter\any($b, static fn (array $p): bool => self::holds($a, $p))) {
            return 0.0;
        }

        $least = \INF;

        foreach ([[$a, $b], [$b, $a]] as [$one, $two]) {
            $count = Iter\count($two);

            foreach ($one as $p) {
                foreach ($two as $i => $start) {
                    $end = $two[($i + 1) % $count];
                    $least = Math\minva($least, self::toSegment($p[0], $p[1], $start[0], $start[1], $end[0], $end[1]));
                }
            }
        }

        return $least;
    }

    private static function toSegment(float $px, float $py, float $ax, float $ay, float $bx, float $by): float
    {
        $dx = $bx - $ax;
        $dy = $by - $ay;
        $along = 0.0 === $dx && 0.0 === $dy ? 0.0 : Math\maxva(0.0, Math\minva(1.0, (($px - $ax) * $dx + ($py - $ay) * $dy) / ($dx * $dx + $dy * $dy)));

        return Math\sqrt(($px - ($ax + $along * $dx)) ** 2 + ($py - ($ay + $along * $dy)) ** 2);
    }

    /**
     * @param list<Point> $polygon
     * @param Point       $p
     */
    private static function holds(array $polygon, array $p): bool
    {
        $inside = false;
        $count = Iter\count($polygon);

        for ($i = 0, $j = $count - 1; $i < $count; $j = $i, ++$i) {
            [$xi, $yi] = $polygon[$i];
            [$xj, $yj] = $polygon[$j];

            if ($yi > $p[1] !== $yj > $p[1] && $p[0] < ($xj - $xi) * ($p[1] - $yi) / ($yj - $yi) + $xi) {
                $inside = !$inside;
            }
        }

        return $inside;
    }
}
