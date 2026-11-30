<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\FeatureGeometry;
use App\Domain\Seating\FloorGeometry;
use App\Enum\FeatureShape;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Math;
use Psl\Vec;

/** Where a room feature reaches, turned, and where a new one lands (sc-4010). */
final class FeatureGeometryTest extends TestCase
{
    /** @return iterable<string, array{FeatureShape, int, int, int, float, float}> */
    public static function extents(): iterable
    {
        yield 'a rectangle unturned' => [FeatureShape::Rectangle, 300, 80, 0, 150, 40];
        yield 'a rectangle a quarter turned' => [FeatureShape::Rectangle, 300, 80, 90, 40, 150];
        yield 'a rectangle turned by its corners' => [FeatureShape::Rectangle, 200, 200, 45, 100 * Math\sqrt(2), 100 * Math\sqrt(2)];
        yield 'an oval a quarter turned' => [FeatureShape::Oval, 300, 80, 90, 40, 150];
        yield 'an oval turned by less than its box' => [FeatureShape::Oval, 300, 100, 45, Math\sqrt((150 ** 2 + 50 ** 2) / 2), Math\sqrt((150 ** 2 + 50 ** 2) / 2)];
        yield 'a circle at any turn' => [FeatureShape::Oval, 50, 50, 15, 25, 25];
    }

    #[Test]
    #[DataProvider('extents')]
    public function aTurnedFeatureReachesAsItsShapeDoes(FeatureShape $shape, int $widthCm, int $lengthCm, int $rotation, float $halfX, float $halfY): void
    {
        $box = FeatureGeometry::box($shape, $widthCm, $lengthCm, $rotation, 1000, 500);

        self::assertEqualsWithDelta([1000 - $halfX, 500 - $halfY, 1000 + $halfX, 500 + $halfY], [$box['x0'], $box['y0'], $box['x1'], $box['y1']], 0.001);
    }

    #[Test]
    public function aFeatureTouchingTheWallsIsInsideAndOneCentimetrePastIsNot(): void
    {
        self::assertTrue(FloorGeometry::inside(FeatureGeometry::box(FeatureShape::Rectangle, 2400, 1800, 0, 1200, 900), 2400, 1800));
        self::assertFalse(FloorGeometry::inside(FeatureGeometry::box(FeatureShape::Rectangle, 2400, 1800, 0, 1201, 900), 2400, 1800));
    }

    #[Test]
    public function anEmptyRoomTakesTheFeatureAtItsCentre(): void
    {
        self::assertSame(['xCm' => 1200, 'yCm' => 900, 'atCentre' => true], FeatureGeometry::landing(FeatureShape::Rectangle, 600, 300, 2400, 1800, []));
    }

    #[Test]
    public function aTakenCentreSendsTheFeatureToTheNearestSpotOnTheGridThatKeepsThirtyCentimetresClear(): void
    {
        $stage = FeatureGeometry::box(FeatureShape::Rectangle, 600, 300, 0, 1200, 900);

        $landing = FeatureGeometry::landing(FeatureShape::Rectangle, 300, 80, 2400, 1800, [$stage]);

        self::assertSame(['xCm' => 1200, 'yCm' => 1150, 'atCentre' => false], $landing, 'below before above at the same distance, as tables');
        self::assertGreaterThanOrEqual(30, ($landing['yCm'] - 40) - $stage['y1']);
    }

    #[Test]
    public function clearanceIsCountedFromTheEdgesNotTheCentres(): void
    {
        $wall = ['x0' => 0.0, 'y0' => 0.0, 'x1' => 2400.0, 'y1' => 870.0];

        self::assertSame(['xCm' => 1200, 'yCm' => 950, 'atCentre' => false], FeatureGeometry::landing(FeatureShape::Oval, 50, 50, 2400, 1800, [$wall]), '870 + 30 + 25 is 925, the next grid line 950');
    }

    #[Test]
    public function aFullRoomTakesTheFeatureAtItsCentre(): void
    {
        $everything = ['x0' => 0.0, 'y0' => 0.0, 'x1' => 2400.0, 'y1' => 1800.0];

        self::assertSame(['xCm' => 1200, 'yCm' => 900, 'atCentre' => true], FeatureGeometry::landing(FeatureShape::Rectangle, 300, 80, 2400, 1800, [$everything]));
    }

    #[Test]
    public function theLandingIsAlwaysOnTheFiftyCentimetreGridFromTheCentre(): void
    {
        $taken = Vec\map([[1200, 900], [1500, 600], [800, 1300]], static fn (array $at): array => FeatureGeometry::box(FeatureShape::Rectangle, 400, 400, 0, $at[0], $at[1]));

        $landing = FeatureGeometry::landing(FeatureShape::Rectangle, 500, 500, 2410, 1810, $taken);

        self::assertSame(0, ($landing['xCm'] - 1205) % 50);
        self::assertSame(0, ($landing['yCm'] - 905) % 50);
        self::assertFalse($landing['atCentre']);
    }

    #[Test]
    public function aWallMovingInPastTheFeatureCutsIt(): void
    {
        $bar = FeatureGeometry::box(FeatureShape::Rectangle, 300, 80, 0, 1200, 900);

        self::assertTrue(FloorGeometry::cutByShrinking($bar, 2400, 1800, 1300, 1800));
        self::assertFalse(FloorGeometry::cutByShrinking($bar, 2400, 1800, 1350, 1800));
    }
}
