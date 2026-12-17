<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\FeatureGeometry;
use App\Domain\Seating\FloorGeometry;
use App\Enum\FeatureShape;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

/** Where the free-floor search lands in small rooms, each spot worked out by hand (sc-126260). */
final class FloorGeometryNearestFreeSpotTest extends TestCase
{
    #[Test]
    public function aSeatKeepsItsNeighboursNameClearAndTakesTheRightBeforeTheLeft(): void
    {
        $neighbour = self::seatAt(500, 50);

        self::assertSame([750, 50], FloorGeometry::nearestFreeSpot(
            self::seatAt(...),
            [$neighbour],
            self::seatWithName(...),
            [[[self::seatWithName(500, 50)], FloorGeometry::PLACE_CLEAR_CM]],
            1000,
            100,
            500,
            50,
            10,
        ), 'the neighbour\'s name ends at 682, so 682 + 46 + 22 is 750; to the left, 478 - 46 - 182 is 250, as far, and the right wins');
    }

    #[Test]
    public function aRoomWithNoClearSpotTakesTheNearestWithNoOverlap(): void
    {
        self::assertSame([300, 50], FloorGeometry::nearestFreeSpot(
            self::seatAt(...),
            [self::seatAt(250, 50)],
            self::seatWithName(...),
            [[[self::seatWithName(250, 50)], FloorGeometry::PLACE_CLEAR_CM]],
            500,
            100,
            250,
            50,
            10,
        ), 'clear needs 500 or 0, both through a wall; the bodies part at 294 or 206, and the right wins');
    }

    #[Test]
    public function aStartOutsideTheRoomTakesTheNearestSpotInsideIt(): void
    {
        self::assertSame([30, 50], FloorGeometry::nearestFreeSpot(self::seatAt(...), [], self::seatWithName(...), [], 1000, 100, -100, 50, 10));
    }

    #[Test]
    public function aFeatureOnTheFiftyCentimetreStepGoesAboveWhenTheFloorBelowIsTaken(): void
    {
        $at = static fn (int $x, int $y): array => FeatureGeometry::box(FeatureShape::Rectangle, 300, 80, 0, $x, $y);
        $stage = ['x0' => 900.0, 'y0' => 750.0, 'x1' => 1500.0, 'y1' => 1050.0];
        $dancefloor = ['x0' => 900.0, 'y0' => 1050.0, 'x1' => 1500.0, 'y1' => 1400.0];

        self::assertSame([1200, 650], FloorGeometry::nearestFreeSpot($at, [$stage, $dancefloor], $at, [[[$stage, $dancefloor], FeatureGeometry::LANDING_CLEAR_CM]], 2400, 1800, 1200, 900, FeatureGeometry::LANDING_STEP_CM), '750 - 30 - 40 is 680, the grid line 650 five steps up; below is twelve steps, either side ten');
    }

    #[Test]
    public function aFullRoomHasNoSpot(): void
    {
        $everything = ['x0' => 0.0, 'y0' => 0.0, 'x1' => 1000.0, 'y1' => 100.0];

        self::assertNull(FloorGeometry::nearestFreeSpot(self::seatAt(...), [$everything], self::seatWithName(...), [[[$everything], FloorGeometry::PLACE_CLEAR_CM]], 1000, 100, 500, 50, 10));
    }

    /** @return array{x0: float, y0: float, x1: float, y1: float} */
    private static function seatAt(int $x, int $y): array
    {
        $r = FloorGeometry::CHAIR_RADIUS_CM;

        return ['x0' => (float) ($x - $r), 'y0' => (float) ($y - $r), 'x1' => (float) ($x + $r), 'y1' => (float) ($y + $r)];
    }

    /** @return array{x0: float, y0: float, x1: float, y1: float} */
    private static function seatWithName(int $x, int $y): array
    {
        return [...self::seatAt($x, $y), 'x1' => (float) ($x + FloorGeometry::CHAIR_RADIUS_CM + FloorGeometry::SEAT_NAME_ROOM_CM)];
    }
}
