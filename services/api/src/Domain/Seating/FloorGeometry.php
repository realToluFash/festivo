<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use App\Entity\SeatingPlan;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingTable;
use App\Enum\TableShape;
use Closure;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** @phpstan-type Box array{x0: float, y0: float, x1: float, y1: float} the floor an item takes, chairs and a row's label tabs included, as the web draws it */
final class FloorGeometry
{
    public const int CHAIR_RADIUS_CM = 22;

    private const int CHAIR_GAP_CM = 28;

    private const int PLACE_GAP_CM = 24;

    private const int ROW_TAB_CM = 52;

    private const int SEARCH_STEP_CM = 10;

    /** What automatic placement keeps between the placing boxes of any two items: a 36-inch row pitch, rows 22 + 46 + 22 cm apart. */
    public const int PLACE_CLEAR_CM = 46;

    /** A single seat's name, drawn to its right, counted in its placing box. */
    public const int SEAT_NAME_ROOM_CM = 160;

    /** How many rings past the nearest spot with no overlap the search still looks for one that keeps the clearance. */
    private const int CLEAR_REACH_RINGS = 21;

    /** Where a copy goes before it looks for free floor: below and to the right of its original. */
    public const array COPY_OFFSET_CM = [60, 420];

    /** Where each copy of a chosen group goes, exactly, so the copies keep the group's arrangement (sc-4717). */
    public const int GROUP_COPY_OFFSET_CM = 50;

    /** @return array{0: float, 1: float} half the table's width and length, chairs included, before it turns */
    public static function extent(TableShape $shape, int $widthCm, int $lengthCm, int $endSeats): array
    {
        if ($shape->isRound()) {
            $radius = $widthCm / 2 + (TableShape::Cocktail === $shape ? self::PLACE_GAP_CM : self::CHAIR_GAP_CM) + self::CHAIR_RADIUS_CM;

            return [$radius, $radius];
        }

        $ends = $endSeats > 0 ? self::CHAIR_GAP_CM + self::CHAIR_RADIUS_CM : 0;

        return [$widthCm / 2 + $ends, $lengthCm / 2 + self::CHAIR_GAP_CM + self::CHAIR_RADIUS_CM];
    }

    /**
     * Seat 1 first, as packages/domain's chairsOf: a round table clockwise from the top; a long one along its top side left to right, down the right end, back along the bottom, up the left end. The ends split with the left taking the odd one, the long sides with the top taking it; a head table seats only its bottom side.
     *
     * @return list<array{0: float, 1: float}> each chair's centre from the table's centre, before it turns, in cm
     */
    public static function chairs(TableShape $shape, int $seats, int $endSeats, int $widthCm, int $lengthCm): array
    {
        if ($shape->isRound()) {
            $radius = $widthCm / 2 + (TableShape::Cocktail === $shape ? self::PLACE_GAP_CM : self::CHAIR_GAP_CM);

            return Vec\map(Vec\range(0, $seats - 1), static function (int $index) use ($radius, $seats): array {
                $angle = (-90 + 360 * $index / $seats) * Math\PI / 180;

                return [$radius * Math\cos($angle), $radius * Math\sin($angle)];
            });
        }

        $ends = Math\minva(Math\maxva($endSeats, 0), $seats);
        $side = $seats - $ends;
        $left = (int) Math\ceil($ends / 2);
        $right = $ends - $left;
        $top = TableShape::Head === $shape ? 0 : (int) Math\ceil($side / 2);
        $bottom = $side - $top;
        $across = static fn (int $count, int $length): array => Vec\map($count > 0 ? Vec\range(0, $count - 1) : [], static fn (int $index): float => -$length / 2 + $length * ($index + 0.5) / $count);

        return [
            ...Vec\map($across($top, $widthCm), static fn (float $x): array => [$x, -$lengthCm / 2 - self::CHAIR_GAP_CM]),
            ...Vec\map($across($right, $lengthCm), static fn (float $y): array => [$widthCm / 2 + self::CHAIR_GAP_CM, $y]),
            ...Vec\map(Vec\reverse($across($bottom, $widthCm)), static fn (float $x): array => [$x, $lengthCm / 2 + self::CHAIR_GAP_CM]),
            ...Vec\map(Vec\reverse($across($left, $lengthCm)), static fn (float $y): array => [-$widthCm / 2 - self::CHAIR_GAP_CM, $y]),
        ];
    }

    /** @return array{0: float, 1: float} half the row's length, its label tab included, and half its depth, before it turns */
    public static function rowExtent(int $seats, int $spacingCm): array
    {
        return [($seats - 1) / 2 * $spacingCm + self::CHAIR_RADIUS_CM + self::ROW_TAB_CM, self::CHAIR_RADIUS_CM];
    }

    /** @return Box the room it covers, turned, at its own place or at the one given */
    public static function bounds(SeatingTable|SeatingRow|SeatingSeat $item, ?int $xCm = null, ?int $yCm = null): array
    {
        [$ex, $ey, $rotation] = match (true) {
            $item instanceof SeatingTable => [...self::extent($item->getShape(), $item->getWidthCm(), $item->getLengthCm(), $item->getEndSeats()), $item->getRotation()],
            $item instanceof SeatingRow => [...self::rowExtent($item->getSeats(), $item->getSpacingCm()), $item->getRotation()],
            default => [self::CHAIR_RADIUS_CM, self::CHAIR_RADIUS_CM, 0],
        };
        $angle = $rotation * Math\PI / 180;
        $halfX = Math\abs($ex * Math\cos($angle)) + Math\abs($ey * Math\sin($angle));
        $halfY = Math\abs($ex * Math\sin($angle)) + Math\abs($ey * Math\cos($angle));
        $x = $xCm ?? $item->getXCm();
        $y = $yCm ?? $item->getYCm();

        return ['x0' => $x - $halfX, 'y0' => $y - $halfY, 'x1' => $x + $halfX, 'y1' => $y + $halfY];
    }

    /**
     * Top to bottom, then left to right, as the web's inReadingOrder: items whose centres sit within half the first one's depth of it share a line, so tables a few centimetres out of line don't read in a zigzag.
     *
     * @template T of SeatingTable|SeatingRow|SeatingSeat
     *
     * @param list<T> $items
     *
     * @return list<T>
     */
    public static function inReadingOrder(array $items): array
    {
        $left = Vec\sort($items, static fn (SeatingTable|SeatingRow|SeatingSeat $a, SeatingTable|SeatingRow|SeatingSeat $b): int => [$a->getYCm(), $a->getXCm()] <=> [$b->getYCm(), $b->getXCm()]);
        $ordered = [];

        while ([] !== $left) {
            $first = $left[0];
            $box = self::bounds($first);
            $reach = ($box['y1'] - $box['y0']) / 2;
            $line = Vec\filter($left, static fn (SeatingTable|SeatingRow|SeatingSeat $item): bool => Math\abs($item->getYCm() - $first->getYCm()) <= $reach);
            $ordered = [...$ordered, ...Vec\sort($line, static fn (SeatingTable|SeatingRow|SeatingSeat $a, SeatingTable|SeatingRow|SeatingSeat $b): int => $a->getXCm() <=> $b->getXCm())];
            $left = Vec\filter($left, static fn (SeatingTable|SeatingRow|SeatingSeat $item): bool => !Iter\contains($line, $item));
        }

        return $ordered;
    }

    /** @param Box $box half a centimetre of rounding either way is still inside */
    public static function inside(array $box, int $widthCm, int $lengthCm): bool
    {
        return $box['x0'] >= -0.5 && $box['y0'] >= -0.5 && $box['x1'] <= $widthCm + 0.5 && $box['y1'] <= $lengthCm + 0.5;
    }

    /** @param Box $box a far wall moving in past its far edge cuts it, even one it was already through */
    public static function cutByShrinking(array $box, int $widthCm, int $lengthCm, int $toWidthCm, int $toLengthCm): bool
    {
        return ($toWidthCm < $widthCm && $box['x1'] > $toWidthCm + 0.5) || ($toLengthCm < $lengthCm && $box['y1'] > $toLengthCm + 0.5);
    }

    /**
     * @param list<SeatingTable|SeatingRow|SeatingSeat> $others
     * @param list<Box>                                 $features the room's features
     *
     * @return array{0: int, 1: int} the nearest spot to the one given, in rings of 10 cm, inside the room, 46 cm clear of the others and 30 cm clear of the features;
     *                               the nearest with no overlap when none is clear within a seat's name and the clearance of it; the spot given, moved into the room, when neither is
     */
    public static function nearestFree(SeatingTable|SeatingRow|SeatingSeat $item, array $others, array $features, SeatingPlan $plan, int $fromX, int $fromY): array
    {
        $theirs = Vec\filter($others, static fn (SeatingTable|SeatingRow|SeatingSeat $other): bool => !$other->getId()->equals($item->getId()));

        return self::nearestFreeSpot(
            static fn (int $x, int $y): array => self::bounds($item, $x, $y),
            [...Vec\map($theirs, self::bounds(...)), ...$features],
            static fn (int $x, int $y): array => self::placingBox($item, $x, $y),
            [[Vec\map($theirs, self::placingBox(...)), self::PLACE_CLEAR_CM], [$features, FeatureGeometry::LANDING_CLEAR_CM]],
            $plan->getWidthCm(),
            $plan->getLengthCm(),
            (int) Math\round($fromX / self::SEARCH_STEP_CM) * self::SEARCH_STEP_CM,
            (int) Math\round($fromY / self::SEARCH_STEP_CM) * self::SEARCH_STEP_CM,
            self::SEARCH_STEP_CM,
        ) ?? self::within($item, $plan, $fromX, $fromY);
    }

    /**
     * @param Closure(int, int): Box            $bodyAt
     * @param list<Box>                         $bodies
     * @param Closure(int, int): Box            $placingAt
     * @param list<array{0: list<Box>, 1: int}> $clearings each set of spaces with the clearance it keeps
     *
     * @return array{0: int, 1: int}|null the nearest spot inside, overlapping no $bodies, clear of every set of spaces by its clearance; else no overlap; else null
     */
    public static function nearestFreeSpot(Closure $bodyAt, array $bodies, Closure $placingAt, array $clearings, int $roomWidthCm, int $roomLengthCm, int $fromX, int $fromY, int $stepCm): ?array
    {
        $last = Math\maxva($roomWidthCm, $roomLengthCm) / $stepCm;
        $free = null;
        $freeRing = 0;

        for ($ring = 0; $ring <= $last; ++$ring) {
            if (null !== $free && ($ring - $freeRing) * $stepCm > self::CLEAR_REACH_RINGS * self::SEARCH_STEP_CM) {
                return $free;
            }

            foreach (self::ring($ring) as [$i, $j]) {
                $x = $fromX + $i * $stepCm;
                $y = $fromY + $j * $stepCm;
                $body = $bodyAt($x, $y);

                if (!self::inside($body, $roomWidthCm, $roomLengthCm)) {
                    continue;
                }

                $placing = $placingAt($x, $y);

                if (Iter\all($clearings, static fn (array $clearing): bool => !self::nearAny($placing, $clearing[0], $clearing[1]))) {
                    return [$x, $y];
                }

                if (null === $free && !self::nearAny($body, $bodies, 0)) {
                    $free = [$x, $y];
                    $freeRing = $ring;
                }
            }
        }

        return $free;
    }

    /** @return array{0: int, 1: int} the spot moved the least way that puts the item inside the room */
    private static function within(SeatingTable|SeatingRow|SeatingSeat $item, SeatingPlan $plan, int $xCm, int $yCm): array
    {
        $box = self::bounds($item, $xCm, $yCm);
        $halfX = ($box['x1'] - $box['x0']) / 2;
        $halfY = ($box['y1'] - $box['y0']) / 2;

        return [
            (int) Math\round(Math\minva(Math\maxva($xCm, $halfX), $plan->getWidthCm() - $halfX)),
            (int) Math\round(Math\minva(Math\maxva($yCm, $halfY), $plan->getLengthCm() - $halfY)),
        ];
    }

    /** @return Box its bounds, and a single seat's name to its right */
    private static function placingBox(SeatingTable|SeatingRow|SeatingSeat $item, ?int $xCm = null, ?int $yCm = null): array
    {
        $box = self::bounds($item, $xCm, $yCm);

        return $item instanceof SeatingSeat ? [...$box, 'x1' => $box['x1'] + self::SEAT_NAME_ROOM_CM] : $box;
    }

    /**
     * Nearest first; at equal distance below, then above, then right, then left.
     *
     * @return list<array{0: int, 1: int}>
     */
    private static function ring(int $ring): array
    {
        static $rings = [];

        if (isset($rings[$ring])) {
            return $rings[$ring];
        }

        $tries = [];

        for ($dx = -$ring; $dx <= $ring; ++$dx) {
            for ($dy = -$ring; $dy <= $ring; ++$dy) {
                if (Math\maxva(Math\abs($dx), Math\abs($dy)) === $ring) {
                    $tries[] = [$dx, $dy];
                }
            }
        }

        $rings[$ring] = Vec\sort($tries, static fn (array $a, array $b): int => [$a[0] ** 2 + $a[1] ** 2, self::side($a)] <=> [$b[0] ** 2 + $b[1] ** 2, self::side($b)]);

        return $rings[$ring];
    }

    /** @param array{0: int, 1: int} $offset */
    private static function side(array $offset): int
    {
        [$dx, $dy] = $offset;

        if (Math\abs($dy) > Math\abs($dx)) {
            return $dy > 0 ? 0 : 1;
        }

        return $dx > 0 ? 2 : 3;
    }

    /**
     * @param Box       $box
     * @param list<Box> $taken
     */
    private static function nearAny(array $box, array $taken, int $clearCm): bool
    {
        foreach ($taken as $theirs) {
            if ($box['x0'] < $theirs['x1'] + $clearCm && $theirs['x0'] < $box['x1'] + $clearCm && $box['y0'] < $theirs['y1'] + $clearCm && $theirs['y0'] < $box['y1'] + $clearCm) {
                return true;
            }
        }

        return false;
    }
}
