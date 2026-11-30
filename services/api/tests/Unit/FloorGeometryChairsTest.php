<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\FloorGeometry;
use App\Enum\TableShape;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\File;
use Psl\Iter;
use Psl\Json;
use Psl\Type;

/** packages/domain/fixtures/chairs.json is also read by seatingTables.test.ts: both sides hold the same numbers. */
final class FloorGeometryChairsTest extends TestCase
{
    #[Test]
    public function everyChairSitsWhereTheScreenDrawsIt(): void
    {
        $cases = Type\vec(Type\shape([
            'shape' => Type\backed_enum(TableShape::class),
            'seats' => Type\int(),
            'widthCm' => Type\int(),
            'lengthCm' => Type\int(),
            'endSeats' => Type\int(),
            'chairs' => Type\vec(Type\vec(Type\num())),
        ]))->coerce(Json\decode(File\read(__DIR__ . '/../../../../packages/domain/fixtures/chairs.json')));

        self::assertNotSame([], $cases);

        foreach ($cases as $case) {
            $placed = FloorGeometry::chairs($case['shape'], $case['seats'], $case['endSeats'], $case['widthCm'], $case['lengthCm']);

            self::assertCount(Iter\count($case['chairs']), $placed, $case['shape']->value . ' of ' . $case['seats']);
            foreach ($case['chairs'] as $index => [$x, $y]) {
                self::assertEqualsWithDelta($x, $placed[$index][0], 0.01, $case['shape']->value . ' chair ' . ($index + 1) . ' x');
                self::assertEqualsWithDelta($y, $placed[$index][1], 0.01, $case['shape']->value . ' chair ' . ($index + 1) . ' y');
            }
        }
    }

    #[Test]
    public function aHeadTableSeatsOnlyItsBottomSide(): void
    {
        foreach (FloorGeometry::chairs(TableShape::Head, 4, 0, 240, 76) as [, $y]) {
            self::assertGreaterThan(0, $y);
        }
    }
}
