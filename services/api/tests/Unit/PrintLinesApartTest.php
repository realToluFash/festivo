<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\Print\MarginLine;
use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Label;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Segment;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

/** When two margin lines read as one, and where a table's name begins on the printed Floor plan (sc-110753). */
final class PrintLinesApartTest extends TestCase
{
    #[Test]
    public function aLineRunningAlongAnotherIsNearIt(): void
    {
        self::assertTrue($this->line(0, 10, 200, 10)->near($this->line(60, 10.3, 300, 10.3), MarginLine::APART));
    }

    #[Test]
    public function aLineThroughAnotherLinesDotIsNearIt(): void
    {
        self::assertTrue($this->line(0, 50, 300, 50)->near($this->line(140, 0, 140, 50), MarginLine::APART));
    }

    #[Test]
    public function aLineEndingJustShortOfAnotherIsNearIt(): void
    {
        self::assertTrue($this->line(0, 50, 300, 50)->near($this->line(140, 0, 140, 48), MarginLine::APART));
    }

    #[Test]
    public function twoLinesTheWidthOfADotApartAreNot(): void
    {
        self::assertFalse($this->line(0, 50, 300, 50)->near($this->line(0, 53, 300, 53), MarginLine::APART));
        self::assertFalse($this->line(0, 50, 300, 50)->near($this->line(140, 0, 140, 47), MarginLine::APART));
    }

    #[Test]
    public function aRouteKeepsClearOfALineAlreadyDrawnAlongItsRow(): void
    {
        $drawn = [$this->line(-8, 40, 400, 40)];

        $routes = new MarginLine([], $drawn, new Box(0.0, 0.0, 600.0, 400.0))->from(new Point(300.0, 60.0), [[40.3, -8.0], [60.0, -8.0]]);

        self::assertArrayNotHasKey(MarginLine::key(40.3), $routes, 'it would run on top of the drawn line');
        self::assertArrayHasKey(MarginLine::key(60.0), $routes);
    }

    #[Test]
    public function aLineBoxedInByADrawnLineCrossesItStraightOverRatherThanPassAName(): void
    {
        $drawn = $this->line(150, 50, 150, 400);
        $name = new Box(100.0, -5.0, 200.0, 52.5);

        $routes = new MarginLine([], [$drawn], new Box(0.0, 0.0, 600.0, 400.0))->past(new Point(300.0, 200.0), [$name], [[200.0, -8.0]]);

        [$route, $passed, $crossed] = $routes[0] ?? self::fail('no route');
        self::assertSame([0, 1], [$passed, $crossed]);
        foreach (Segment::path($route) as $segment) {
            self::assertFalse($segment->cuts($name), 'it passes the name');
            self::assertFalse($segment->near(new Segment($drawn->from, $drawn->from), MarginLine::APART), 'it comes near the drawn line\'s end');
            self::assertFalse($segment->near(new Segment($drawn->to, $drawn->to), MarginLine::APART), 'it comes near the drawn line\'s dot');
        }
    }

    #[Test]
    public function aLineMayNotCrossAnotherWithinADotsWidthOfItsEnd(): void
    {
        $drawn = $this->line(150, 50, 150, 400);

        $routes = new MarginLine([], [$drawn], new Box(0.0, 0.0, 600.0, 400.0))->past(new Point(300.0, 51.0), [], [[51.0, -8.0]]);

        [$route, , $crossed] = $routes[0] ?? self::fail('no route');
        self::assertSame(0, $crossed, 'it goes round the end, as nothing is in the way');
        foreach (Segment::path($route) as $segment) {
            self::assertFalse($segment->near($drawn, MarginLine::APART));
        }
    }

    #[Test]
    public function aTablesNameBeginsWhereItsWordsDoNotAtTheTable(): void
    {
        $box = new Label(100.0, 50.0, 60.0, 13.8, false, 4.5)->box(1.0);

        self::assertSame([70.0, 54.5, 130.0, 68.3], [$box->x0, $box->y0, $box->x1, $box->y1]);
    }

    private function line(float $x0, float $y0, float $x1, float $y1): Segment
    {
        return new Segment(new Point($x0, $y0), new Point($x1, $y1));
    }
}
