<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\Print\SpaceEdge;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Math;
use Psl\Str;

/** An empty wheelchair space's dashed edge on the printed Floor plan (sc-126590). */
final class SpaceEdgeTest extends TestCase
{
    #[Test]
    public function aWholeNumberOfEqualDashesGoesExactlyOnceRoundAtEverySize(): void
    {
        foreach (['the 120-table sample\'s chair, 44 cm at 0.22 pt/cm' => 44 * 0.22, 'a plan drawn smaller to fit its margin name' => 44 * 0.11, 'the legend key, 3.2 mm' => 3.2 * 72 / 25.4, 'a large chair' => 30.0] as $what => $side) {
            [$count, $dash, $gap] = SpaceEdge::dashes($side);

            self::assertGreaterThanOrEqual(4, $count, $what);
            self::assertEqualsWithDelta(SpaceEdge::length($side), $count * ($dash + $gap), 1e-9, $what . ': the last gap closes on the first dash');
            self::assertEqualsWithDelta(2.0 / 1.5, $dash / $gap, 1e-9, $what . ': dash and gap stretched by one factor');
            self::assertEqualsWithDelta(1.0, $dash / 2.0, 0.5 / $count + 1e-9, $what . ': the nearest whole number of 2 on 1.5');
        }
    }

    #[Test]
    public function theEdgeIsA1PtInkPathRoundTheRoundedSquareCarryingThoseDashes(): void
    {
        $side = 44 * 0.22;
        [, $dash, $gap] = SpaceEdge::dashes($side);

        $svg = SpaceEdge::svg($side);

        self::assertStringContainsString('viewBox="0 0 9.6800 9.6800"', $svg);
        self::assertStringContainsString('fill="none" stroke="#000" stroke-width="1.0000"', $svg);
        self::assertStringContainsString('stroke-dasharray="' . Str\format_number($dash, 4, '.', '') . ' ' . Str\format_number($gap, 4, '.', '') . '"', $svg);
        self::assertSame(4, \substr_count($svg, ' 0 0 1 '), 'four rounded corners');
        self::assertStringContainsString('A' . Str\format_number(0.175 * $side - 0.5, 4, '.', '') . ' ', $svg, 'the outer edge rounded at 17.5% of the side, as the demo draws it');
        self::assertEqualsWithDelta(4 * ($side - 1 - 2 * (0.175 * $side - 0.5)) + 2 * Math\PI * (0.175 * $side - 0.5), SpaceEdge::length($side), 1e-9, 'measured along the line\'s middle round the 17.5% corner');
    }
}
