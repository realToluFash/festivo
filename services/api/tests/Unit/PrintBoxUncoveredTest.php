<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\Print\Model\Box;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Iter;

/** What of a feature no name covers, and the strip to it, as the demo's uncovered() and besideClear() have them (sc-110753). */
final class PrintBoxUncoveredTest extends TestCase
{
    private Box $pillar;

    private Box $below;

    protected function setUp(): void
    {
        $this->pillar = new Box(100.0, 100.0, 120.0, 120.0);
        $this->below = new Box(92.0, 124.0, 128.0, 140.0);
    }

    #[Test]
    public function aNameClippingTheCornerAwayFromTheChipLeavesItBeside(): void
    {
        self::assertTrue($this->seen($this->below, $this->pillar, new Box(60.0, 80.0, 106.0, 106.0)));
    }

    #[Test]
    public function aNameOverAnotherPartDippingIntoTheBandLeavesItBeside(): void
    {
        self::assertTrue($this->seen($this->below, $this->pillar, new Box(60.0, 90.0, 106.0, 130.0)));
    }

    #[Test]
    public function aNameOverTheNearEdgeWithTheOnlyWayPastItIsBetween(): void
    {
        self::assertFalse($this->seen($this->below, $this->pillar, new Box(60.0, 112.0, 160.0, 122.0)));
    }

    #[Test]
    public function aNameAcrossTheNearSideIsBetween(): void
    {
        self::assertFalse($this->seen($this->below, $this->pillar, new Box(90.0, 110.0, 130.0, 120.0)));
    }

    #[Test]
    public function aHairlineUnder1PtLeavesThePillarCoveredWhole(): void
    {
        $hairline = new Box(90.0, 90.0, 130.0, 119.7);

        self::assertSame([], $this->pillar->uncovered($hairline));
        self::assertFalse($this->seen($this->below, $this->pillar, $hairline));
    }

    #[Test]
    public function aBand1PtDeepIsSeen(): void
    {
        $band = new Box(90.0, 90.0, 130.0, 119.0);

        self::assertEquals([new Box(100.0, 119.0, 120.0, 120.0)], $this->pillar->uncovered($band));
        self::assertTrue($this->seen($this->below, $this->pillar, $band));
    }

    #[Test]
    public function twoNamesSplittingASmallFeatureLeaveItsClearHalfSeenInEitherOrder(): void
    {
        $small = new Box(0.0, 0.0, 10.0, 2.4);
        $above = new Box(5.0, -10.0, 20.0, 0.9);
        $count = new Box(5.0, 1.8, 20.0, 20.0);
        $left = new Box(-15.0, 0.0, -5.0, 2.4);

        foreach ([[$above, $count], [$count, $above]] as $names) {
            self::assertNotSame([], $small->uncovered(...$names));
            self::assertTrue($this->seen($left, $small, ...$names));
        }
    }

    #[Test]
    public function aFeatureUnder1PtAcrossHasNoUncoveredPart(): void
    {
        $thin = new Box(100.0, 100.0, 100.8, 120.0);

        self::assertSame([], $thin->uncovered());
        self::assertFalse($this->seen(new Box(104.0, 100.0, 130.0, 120.0), $thin));
    }

    #[Test]
    public function aFeatureNamesCoverWholeHasNoUncoveredPart(): void
    {
        $over = new Box(90.0, 90.0, 130.0, 130.0);

        self::assertSame([], $this->pillar->uncovered($over));
        self::assertFalse($this->seen($this->below, $this->pillar, $over));
    }

    private function seen(Box $chip, Box $feature, Box ...$names): bool
    {
        return Iter\any(
            $feature->uncovered(...$names),
            static fn (Box $part): bool => !Iter\any($names, $chip->stripTo($part)->crosses(...)),
        );
    }
}
