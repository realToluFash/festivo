<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\Print\FeatureChips;
use App\Domain\Seating\Print\InstrumentSans;
use App\Domain\Seating\Print\MarginLine;
use App\Domain\Seating\Print\Model\Bands;
use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Chip;
use App\Domain\Seating\Print\Model\FeatureMark;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Segment;
use App\Domain\Seating\Print\Model\Sheet;
use App\Enum\FeatureShape;
use App\Enum\RoomFeatureKind;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

/** Where a feature's name goes on the printed Floor plan (sc-110753). */
final class FeatureChipsTest extends TestCase
{
    #[Test]
    public function aNameThatFitsOnItsFeatureSitsOnItsMiddle(): void
    {
        [$chip] = $this->place([$this->feature(RoomFeatureKind::Stage, 300, 100, 200, 80)]);

        self::assertSame('on', $chip->where);
        self::assertSame([300.0, 100.0], [$chip->x, $chip->y]);
        self::assertNull($chip->leader);
    }

    #[Test]
    public function aChipWith06PtToSpareOnEverySideSitsOnItsFeatureInsideItsEdgeLine(): void
    {
        [$chip] = $this->place([$this->deep(172)]);

        self::assertSame('on', $chip->where);
        self::assertEqualsWithDelta(0.6, $chip->box()->y0 - 91.4, 1e-9, '0.6 pt in from the top of the outline, half the 1.2 pt line');
    }

    #[Test]
    public function theSameChipWith05PtToSpareIsNotOnItsFeature(): void
    {
        [$chip] = $this->place([$this->deep(170)]);

        self::assertNotSame('on', $chip->where);
    }

    #[Test]
    public function aTurnedFeatureHoldsItsChipWith06PtToSpare(): void
    {
        [$chip] = $this->place([FeatureMark::fromCm(RoomFeatureKind::Bar, ['Bar'], FeatureShape::Rectangle, 3000, 1000, 172, 2000, 90, 0.1)]);

        self::assertSame('on', $chip->where);
    }

    #[Test]
    public function anOvalHoldsAChipOnlyWhenEveryCornerIs06PtFromItsOutlineNotFromAShrunkEllipse(): void
    {
        $oval = FeatureMark::fromCm(RoomFeatureKind::Area, ['Cake table'], FeatureShape::Oval, 3000, 1000, 2000, 200, 0, 0.1);

        self::assertTrue($oval->holds(Box::around(300.0, 100.0, 102.0, 16.0)), 'corners 0.6 pt from the outline');
        self::assertFalse($oval->holds(Box::around(300.0, 100.0, 104.0, 16.0)), 'corners 0.53 pt from it, inside the axes shrunk by 0.6 pt');
    }

    #[Test]
    public function aTurnedOvalMeasuresItsCornersTheSameWay(): void
    {
        $oval = FeatureMark::fromCm(RoomFeatureKind::Area, ['Cake table'], FeatureShape::Oval, 3000, 1000, 200, 2000, 90, 0.1);

        self::assertTrue($oval->holds(Box::around(300.0, 100.0, 102.0, 16.0)));
        self::assertFalse($oval->holds(Box::around(300.0, 100.0, 104.0, 16.0)));
    }

    #[Test]
    public function the80CmBarOfThe120TableSample176PtDeepHoldsBar(): void
    {
        $bar = FeatureMark::fromCm(RoomFeatureKind::Bar, ['Bar'], FeatureShape::Rectangle, 2050, 1200, 500, 80, 0, 0.22);

        [$chip] = $this->place([$bar]);

        self::assertEqualsWithDelta(17.6, $bar->l, 1e-9);
        self::assertSame('on', $chip->where);
        self::assertTrue($bar->holds($chip->box()));
    }

    #[Test]
    public function aTablesNameOverTheMiddleSlidesTheChipAlongTheFeature(): void
    {
        $label = new Box(280.0, 90.0, 320.0, 110.0);

        [$chip] = $this->place([$this->feature(RoomFeatureKind::Stage, 300, 100, 300, 40)], [$label]);

        self::assertSame('on', $chip->where);
        self::assertFalse($chip->box()->crosses($label));
    }

    #[Test]
    public function aPillarTooSmallForItsNameIsNamedBesideIt(): void
    {
        [$chip] = $this->place([$this->feature(RoomFeatureKind::Pillar, 300, 200, 10, 10, FeatureShape::Oval)]);

        self::assertSame('beside', $chip->where);
        self::assertFalse($chip->box()->crosses(new Box(295.0, 195.0, 305.0, 205.0)));
    }

    #[Test]
    public function aPillarWhoseOnlyClearSpotWithin44PtHasATablesNameBetweenIsNamedInTheMarginWithALineAndADot(): void
    {
        $labels = [new Box(150.0, 4.0, 290.0, 18.0), new Box(310.0, 4.0, 450.0, 18.0), new Box(280.0, 22.0, 320.0, 36.0)];
        $pillar = $this->feature(RoomFeatureKind::Pillar, 300, 6, 6, 6, FeatureShape::Oval);

        [$chip] = $this->place([$pillar], $labels);

        self::assertSame('margin', $chip->where, 'below the name under it is within 44 pt, but not just beside it');
        self::assertTrue($chip->fits);
        $this->assertLineClear($chip, $labels);
        self::assertTrue($pillar->covers(Iter\last($chip->leader ?? []) ?? self::fail('no line')), 'the dot is on the pillar');
    }

    #[Test]
    public function aPillarWhoseEdgeATablesNameCoversWithItsOnlyClearSpotWithin44PtBeyondThatNameIsNamedInTheMargin(): void
    {
        $edge = new Box(240.0, 175.0, 360.0, 192.0);
        $labels = [$edge, new Box(150.0, 176.0, 283.0, 300.0), new Box(317.0, 176.0, 450.0, 300.0), new Box(283.0, 217.0, 317.0, 300.0)];

        [$chip] = $this->place([$this->feature(RoomFeatureKind::Pillar, 300, 200, 30, 30)], $labels);

        self::assertSame('margin', $chip->where, 'above the name over its top edge is within 44 pt, but that name lies between');
    }

    #[Test]
    public function aPillarWhoseCornerAwayFromTheChipANameClipsKeepsItsChipBesideTheUncoveredPart(): void
    {
        $clip = new Box(250.0, 170.0, 296.0, 196.0);
        $pillar = $this->feature(RoomFeatureKind::Pillar, 300, 200, 20, 20);

        [$chip] = $this->place([$pillar], [$clip]);

        self::assertSame('beside', $chip->where);
        self::assertTrue(Iter\any(
            $pillar->box->uncovered($clip),
            static fn (Box $part): bool => !$chip->box()->stripTo($part)->crosses($clip),
        ), 'nothing between the chip and the part no name covers');
    }

    #[Test]
    public function aPillarWhoseOnlyUncoveredPartIsUnder1PtAcrossIsCoveredWholeWithItsNameInTheMarginAndItsDotJustBeside(): void
    {
        $labels = [new Box(250.0, 150.0, 350.0, 209.7)];
        $pillar = $this->feature(RoomFeatureKind::Pillar, 300, 200, 20, 20);

        [$chip] = $this->place([$pillar], $labels);

        self::assertSame('margin', $chip->where, 'a 0.3 pt sliver below the name is no pillar a reader sees');
        self::assertTrue($chip->fits);
        $this->assertLineClear($chip, $labels);
        $dot = Iter\last($chip->leader ?? []) ?? self::fail('no line');
        self::assertFalse($pillar->box->contains($dot), 'beside the pillar, not on its sliver');
    }

    #[Test]
    public function aNameWithNoClearSpotGoesToTheNearestSideMarginWithALineClearOfEveryTablesName(): void
    {
        $labels = $this->wallOfLabels();

        [$chip] = $this->place([$this->bar(212)], $labels);

        self::assertSame('margin', $chip->where);
        self::assertTrue($chip->fits);
        self::assertLessThan(0.0, $chip->box()->x1, 'outside the left wall');
        self::assertGreaterThanOrEqual(Sheet::PRINTABLE, $this->sheet()->left + $chip->box()->x0, '12 pt from the paper');
        $this->assertLineClear($chip, $labels);
        self::assertEquals(new Point(60.0, 212.0), Iter\last($chip->leader ?? []), 'ends on the feature');
    }

    #[Test]
    public function aMarginNameKeepsOffATablesNameThatRunsPastTheWall(): void
    {
        $past = new Box(-90.0, 196.0, 1.0, 207.0);
        $labels = [...$this->wallOfLabels(), $past];

        [$chip] = $this->place([$this->bar(212)], $labels);

        self::assertSame('margin', $chip->where);
        self::assertFalse($chip->box()->crosses($past), 'the chip covers the name');
        $this->assertLineClear($chip, $labels);
    }

    #[Test]
    public function aNameWhoseMarginBesideTheWallTablesNamesRunPastSitsBeyondTheFurthestOfThemOnTheNearestSide(): void
    {
        $labels = Vec\map(Vec\range(0, 16), static fn (int $i): Box => new Box(2.0, $i * 24.0, 620.0, $i * 24.0 + 16.0));

        [$chip] = $this->place([$this->feature(RoomFeatureKind::Bar, 500, 212, 40, 3)], $labels);

        self::assertSame('margin', $chip->where);
        self::assertTrue($chip->fits);
        self::assertFalse($chip->full);
        self::assertGreaterThanOrEqual(620.0, $chip->box()->x0, 'beyond the names past the right wall');
        $this->assertLineClear($chip, $labels);
        self::assertEquals(new Point(500.0, 212.0), Iter\last($chip->leader ?? []), 'ends on the feature');
    }

    #[Test]
    public function aFeatureWhollyUnderATablesNameHasItsDotJustBesideItWithALineClearOfEveryName(): void
    {
        $labels = $this->wallOfLabels();
        $pillar = $this->feature(RoomFeatureKind::Pillar, 300, 200, 6, 6, FeatureShape::Oval);

        [$chip] = $this->place([$pillar], $labels);

        self::assertSame('margin', $chip->where);
        self::assertTrue($chip->fits);
        self::assertFalse($chip->full);
        $this->assertLineClear($chip, $labels);
        $dot = Iter\last($chip->leader ?? []) ?? self::fail('no line');
        self::assertFalse($pillar->box->contains($dot), 'beside the pillar, not on it');
        foreach ($labels as $label) {
            self::assertFalse($label->grown(2.0)->contains($dot), 'under a table\'s name');
        }
        self::assertEqualsWithDelta(300.0, $dot->x, 0.01, 'straight above or below the middle');
        self::assertEqualsWithDelta(10.5, Math\abs($dot->y - 200.0), 0.01, 'just off the name over the middle, the nearest clear point');
    }

    #[Test]
    public function aFeaturePartlyUnderATablesNameHasItsDotOnItsClearPartNearestItsMiddle(): void
    {
        $labels = $this->wallOfLabels();
        $stage = $this->feature(RoomFeatureKind::Stage, 300, 200, 40, 30);

        [$chip] = $this->place([$stage], $labels);

        self::assertSame('margin', $chip->where);
        self::assertTrue($chip->fits);
        $this->assertLineClear($chip, $labels);
        $dot = Iter\last($chip->leader ?? []) ?? self::fail('no line');
        self::assertTrue($stage->covers($dot), 'on the stage');
        self::assertEqualsWithDelta(300.0, $dot->x, 0.01);
        self::assertEqualsWithDelta(10.5, Math\abs($dot->y - 200.0), 0.01, 'between the names, nearest the middle');
    }

    #[Test]
    public function aNameBetweenTheMarginAndThePillarOnEveryShortLineSendsTheLineThroughTheGapBetweenTwoNames(): void
    {
        $labels = [
            ...Vec\filter($this->wallOfLabels(), static fn (Box $row): bool => 192.0 !== $row->y0),
            new Box(2.0, 192.0, 150.0, 208.0),
            new Box(170.0, 192.0, 598.0, 208.0),
            new Box(100.0, 211.0, 110.0, 213.0),
        ];
        $pillar = $this->feature(RoomFeatureKind::Pillar, 250, 212, 6, 6, FeatureShape::Oval);

        [$chip] = $this->place([$pillar], $labels);

        self::assertSame('margin', $chip->where);
        self::assertTrue($chip->fits);
        $this->assertLineClear($chip, $labels);
        $leader = $chip->leader ?? self::fail('no line');
        self::assertGreaterThan(150.0, $leader[1]->x, 'down through the gap in the row');
        self::assertLessThan(170.0, $leader[1]->x, 'down through the gap in the row');
    }

    #[Test]
    public function aNameWhoseNearestMarginHasNoClearLineGoesToTheOtherSidesMarginWithAClearLine(): void
    {
        $labels = [...$this->wallOfLabels(), new Box(100.0, 211.0, 110.0, 213.0)];

        [$chip] = $this->place([$this->feature(RoomFeatureKind::Pillar, 250, 212, 6, 6, FeatureShape::Oval)], $labels);

        self::assertSame('margin', $chip->where);
        self::assertTrue($chip->fits);
        self::assertGreaterThan(600.0, $chip->box()->x0, 'outside the right wall');
        $this->assertLineClear($chip, $labels);
        self::assertLessThanOrEqual(MarginLine::MOST_BENDS + 1, Iter\count($chip->segments()));
    }

    #[Test]
    public function aLineMayTakeFourBendsThroughTheGapsInTwoRowsOfNames(): void
    {
        $labels = [
            ...Vec\filter($this->wallOfLabels(), static fn (Box $row): bool => !Iter\contains([168.0, 192.0], $row->y0)),
            new Box(2.0, 168.0, 150.0, 184.0),
            new Box(170.0, 168.0, 330.0, 184.0),
            new Box(350.0, 168.0, 598.0, 184.0),
            new Box(2.0, 192.0, 240.0, 208.0),
            new Box(260.0, 192.0, 598.0, 208.0),
            new Box(225.0, 211.0, 235.0, 213.0),
            new Box(265.0, 211.0, 275.0, 213.0),
            new Box(100.0, 187.0, 110.0, 189.0),
            new Box(400.0, 187.0, 410.0, 189.0),
        ];

        [$chip] = $this->place([$this->feature(RoomFeatureKind::Pillar, 250, 212, 6, 6, FeatureShape::Oval)], $labels);

        self::assertSame('margin', $chip->where);
        self::assertTrue($chip->fits);
        self::assertLessThan(0.0, $chip->box()->x1, 'the nearest side\'s margin');
        $this->assertLineClear($chip, $labels);
        self::assertGreaterThan(2, Iter\count($chip->segments()), 'more bends than the two the old line had');
        self::assertLessThanOrEqual(MarginLine::MOST_BENDS + 1, Iter\count($chip->segments()));
        foreach ($chip->segments() as $line) {
            self::assertTrue($line->from->x === $line->to->x || $line->from->y === $line->to->y, 'a right-angle bend');
        }
    }

    #[Test]
    public function aFeatureClosedInByNamesHasALineThatBreaks3PtShortOfAndBeyondEachNameItPassesAndThePlanStaysItsSize(): void
    {
        $labels = [...$this->wallOfLabels(), new Box(100.0, 211.0, 110.0, 213.0), new Box(490.0, 211.0, 500.0, 213.0)];
        $sheet = $this->sheet();

        $chips = new FeatureChips([
            $this->feature(RoomFeatureKind::Pillar, 250, 212, 6, 6, FeatureShape::Oval),
            $this->feature(RoomFeatureKind::Pillar, 350, 212, 6, 6, FeatureShape::Oval),
        ], $labels, [], $sheet)->place();

        foreach ($chips as $chip) {
            self::assertSame('margin', $chip->where);
            self::assertFalse($chip->fits);
            self::assertFalse($chip->full, 'a blocked line never draws the plan smaller');
            self::assertCount(1, $chip->gaps, 'it passes one name');
            foreach ($chip->segments() as $line) {
                foreach ($labels as $label) {
                    self::assertFalse($line->cuts($label->grown(3.0)), 'the line touches a name\'s words');
                }
            }
            self::assertEquals(new Point(Iter\first($chip->leader ?? [])?->x ?? 0.0, 212.0), Iter\first($chip->leader ?? []));
        }
        self::assertLessThan(0.0, $chips[0]->box()->x1, 'the nearest margin when tied');
        self::assertGreaterThan(600.0, $chips[1]->box()->x0, 'the nearest margin when tied');
        self::assertEqualsWithDelta(97.0, $chips[0]->segments()[0]->to->x, 0.01, '3 pt short of the name');
        self::assertEqualsWithDelta(113.0, $chips[0]->segments()[1]->from->x, 0.01, '3 pt beyond it');
        foreach ($chips[0]->route() as $line) {
            foreach ($chips[1]->route() as $other) {
                self::assertFalse($line->near($other, MarginLine::APART), 'two lines cross or touch');
            }
        }
        self::assertSame(0.0, FeatureChips::overrun($chips, $sheet));
    }

    #[Test]
    public function aDotItsBrokenLineCouldReachOnlyWithUnder3PtPastTheBreakMovesToTheNextPointAndTheLineRunsAtLeast3PtToIt(): void
    {
        $labels = [...$this->wallOfLabels(), new Box(100.0, 211.0, 110.0, 213.0), new Box(490.0, 211.0, 500.0, 213.0)];
        $pillar = $this->feature(RoomFeatureKind::Pillar, 114, 212, 2, 2, FeatureShape::Oval);

        [$chip] = $this->place([$pillar], $labels);
        $runs = $chip->runs();
        $dot = Iter\last($chip->leader ?? []) ?? self::fail('no line');
        $last = Iter\last($runs) ?? self::fail('no line');

        self::assertSame('margin', $chip->where);
        self::assertFalse($dot->is(new Point(114.0, 212.0)), 'the middle, 1 pt past the break, gives way');
        self::assertTrue(Iter\last($last)?->is($dot) ?? false, 'the line reaches its dot');
        self::assertGreaterThan(1, Iter\count($runs), 'the line still breaks at the name it passes');
        $length = Math\sum_floats(Vec\map(Segment::path($last), static fn (Segment $one): float => Math\abs($one->to->x - $one->from->x) + Math\abs($one->to->y - $one->from->y)));
        self::assertGreaterThanOrEqual(3.0, $length, 'at least 3 pt from its last break to the dot');
    }

    #[Test]
    public function aClosedInLineBreaksOnlyWhereItCrossesANameAndStillReachesADotJustBesideAnother(): void
    {
        $crossed = new Box(90.0, 100.0, 110.0, 118.0);
        $chip = new Chip(RoomFeatureKind::Pillar, ['Pillar'], -30.0, 50.0, 44.0, 16.0, 'margin', [new Point(-8.0, 50.0), new Point(100.0, 50.0), new Point(100.0, 118.5), new Point(200.0, 118.5)], false, false, [$crossed]);

        $runs = $chip->runs();

        self::assertCount(2, $runs, 'one break, at the name the line crosses');
        self::assertEquals(new Point(100.0, 99.0), Iter\last($runs[0]), 'stops a point short of the name');
        self::assertEquals([new Point(100.0, 118.5), new Point(200.0, 118.5)], $runs[1], 'the run beside the name is drawn whole, to the dot');
    }

    #[Test]
    public function aPillarClosedInOnlyByOtherFeaturesNamesHasALineThatBreaks3PtShortOfAndBeyondTheNameItPassesAndReachesItsDot(): void
    {
        $stages = [
            $this->feature(RoomFeatureKind::Stage, 300, 180, 50, 22),
            $this->feature(RoomFeatureKind::Stage, 300, 214, 50, 22),
            $this->feature(RoomFeatureKind::Stage, 264, 197, 22, 70, rotation: 90),
            $this->feature(RoomFeatureKind::Stage, 336, 197, 22, 70, rotation: 90),
        ];
        $pillar = $this->feature(RoomFeatureKind::Pillar, 300, 197, 4, 4, FeatureShape::Oval);

        $chips = $this->place([...$stages, $pillar]);
        $chip = $chips[4];

        self::assertSame('margin', $chip->where);
        self::assertFalse($chip->fits);
        self::assertNotSame([], $chip->gaps, 'it passes another feature\'s name');
        foreach ($chip->segments() as $line) {
            foreach (Vec\take($chips, 4) as $other) {
                self::assertFalse($line->cuts($other->box()->grown(3.0)), 'the line touches another name\'s words');
            }
        }
        self::assertTrue(Iter\last($chip->segments())?->to->is(Iter\last($chip->leader ?? []) ?? self::fail('no line')) ?? false, 'the line ends in its dot');
        self::assertTrue($pillar->covers(Iter\last($chip->leader ?? []) ?? self::fail('no line')), 'the dot is on the pillar');
    }

    #[Test]
    public function aPillarUnderNamesReachingFurtherThan44PtRoundItStillHasItsDotWhereNoNameIsAndALineClearOfEveryName(): void
    {
        $labels = [...$this->wallOfLabels(), ...Vec\map(Vec\range(0, 14), static fn (int $i): Box => new Box(2.0, 120.0 + $i * 12.0, 598.0, 132.0 + $i * 12.0))];

        [$chip] = new FeatureChips([$this->feature(RoomFeatureKind::Pillar, 300, 212, 6, 6, FeatureShape::Oval)], $labels, [], $this->sheet())->place();

        self::assertSame('margin', $chip->where);
        $dot = Iter\last($chip->leader ?? []);
        self::assertNotNull($dot);
        foreach ($labels as $label) {
            self::assertFalse($label->grown(2.0)->contains($dot), 'the dot sits under a name');
            foreach ($chip->segments() as $line) {
                self::assertFalse($line->cuts($label->grown(2.0)), 'the line touches a name\'s words');
            }
        }
        self::assertTrue(Iter\last($chip->segments())?->to->is($dot) ?? false, 'the line ends in its dot');
    }

    #[Test]
    public function aLineThatMustPassANameTakesUpToFourBendsToPassFewerOfThem(): void
    {
        $names = [new Box(100.0, -10.0, 110.0, 410.0), new Box(200.0, -10.0, 210.0, 145.0), new Box(200.0, 150.0, 210.0, 250.0), new Box(200.0, 255.0, 210.0, 410.0)];

        $found = new MarginLine([], [], new Box(0.0, 0.0, 600.0, 400.0))->past(new Point(300.0, 200.0), $names, [[200.0, -8.0]]);

        [$leader, $passed] = $found[0];
        self::assertSame(1, $passed, 'only the name no route goes round');
        self::assertEquals(new Point(-8.0, 200.0), $leader[0]);
        self::assertEquals(new Point(300.0, 200.0), Iter\last($leader));
        self::assertLessThanOrEqual(MarginLine::MOST_BENDS + 2, Iter\count($leader));
        foreach (Segment::path($leader) as $line) {
            foreach (Vec\drop($names, 1) as $name) {
                self::assertFalse($line->cuts($name), 'the line passes a name it could go round');
            }
        }
    }

    #[Test]
    public function aPillarClosedInAmongAHundredAndTwentyHandPlacedTablesIsNamedInUnderTenSeconds(): void
    {
        $nudge = static fn (int $i): float => 4.0 * Math\sin($i * 2.3);
        $labels = Vec\flat_map(Vec\range(0, 119), static function (int $i) use ($nudge): array {
            [$x, $y] = [10.0 + ($i % 12) * 49.0, 8.0 + Math\div($i, 12) * 39.0];

            return [
                new Box($x + $nudge(4 * $i), $y + $nudge(4 * $i + 1), $x + 40.0 + $nudge(4 * $i + 2), $y + 12.0 + $nudge(4 * $i + 3)),
                new Box($x + 8.0 + $nudge(4 * $i + 3), $y + 14.0 + $nudge(4 * $i + 2), $x + 32.0 + $nudge(4 * $i + 1), $y + 24.0 + $nudge(4 * $i)),
            ];
        });
        $ring = [new Box(270.0, 180.0, 330.0, 190.0), new Box(270.0, 214.0, 330.0, 224.0), new Box(270.0, 180.0, 280.0, 224.0), new Box(320.0, 180.0, 330.0, 224.0)];

        $started = \microtime(true);
        [$chip] = $this->place([$this->feature(RoomFeatureKind::Pillar, 300, 202, 6, 6, FeatureShape::Oval)], [...$labels, ...$ring]);

        self::assertLessThan(10.0, \microtime(true) - $started);
        self::assertSame('margin', $chip->where);
        self::assertNotSame([], $chip->gaps, 'closed in, its line passes a name');
    }

    #[Test]
    public function anExitWhoseRoomSideIsFullIsNamedJustOutsideItsWall(): void
    {
        [$chip] = $this->place([$this->feature(RoomFeatureKind::Exit, 4, 212, 40, 8, rotation: 90)], $this->wallOfLabels());

        self::assertSame('beside', $chip->where);
        self::assertLessThan(0.0, $chip->box()->x1);
        self::assertNull($chip->leader);
    }

    #[Test]
    public function anExitsNameNeverSitsOnAPillarsMiddle(): void
    {
        $pillar = $this->feature(RoomFeatureKind::Pillar, 30, 212, 6, 6, FeatureShape::Oval);

        [$exit] = $this->place([$this->exitOnTheLeftWall(), $pillar]);

        self::assertFalse($exit->box()->crosses(Box::around(30.0, 212.0, 6.0, 6.0)), 'within 3 pt of the pillar\'s middle');
    }

    #[Test]
    public function aPillarNamedInTheMarginBesideAnExitsNameHasALineClearOfIt(): void
    {
        $labels = $this->wallOfLabels(40.0);

        $chips = $this->place([$this->exitOnTheLeftWall(), $this->feature(RoomFeatureKind::Pillar, 30, 212, 6, 6, FeatureShape::Oval)], $labels);

        self::assertSame('margin', $chips[1]->where);
        self::assertTrue($chips[1]->fits);
        $this->assertLineClear($chips[1], [...$labels, $chips[0]->box()]);
    }

    #[Test]
    public function sixNamesLowInTheRoomStackUpTheMarginWithoutOverlapAndNoTwoLinesCross(): void
    {
        $labels = $this->wallOfLabels();

        $chips = $this->place(Vec\map([260, 284, 308, 332, 356, 380], $this->bar(...)), $labels);

        self::assertCount(6, Vec\filter($chips, static fn (Chip $chip): bool => 'margin' === $chip->where && $chip->fits));
        foreach ($chips as $i => $one) {
            $this->assertLineClear($one, $labels);
            self::assertLessThanOrEqual($this->sheet()->foot(), $one->box()->y1, 'never below the band under the plan');
            foreach ($chips as $j => $other) {
                if ($i === $j) {
                    continue;
                }
                self::assertFalse($one->box()->crosses($other->box()), 'two names overlap');
                foreach ($one->segments() as $line) {
                    self::assertFalse($line->cuts($other->box()), 'a line runs through another name');
                    foreach ($other->segments() as $crossing) {
                        self::assertFalse($line->near($crossing, MarginLine::APART), 'two lines cross or touch');
                    }
                }
            }
        }
    }

    #[Test]
    public function onAKeyedSheetTheFirstMarginNameTakesItsFirstClearLineAndTheLaterOneLeftWithNoneGoesToTheBand(): void
    {
        $labels = Vec\map([[6, 108, 589, 122], [34, 132, 572, 146], [29, 156, 640, 170], [15, 180, 571, 194], [-34, 204, 695, 218]], static fn (array $b): Box => new Box((float) $b[0], (float) $b[1], (float) $b[2], (float) $b[3]));
        $features = [
            FeatureMark::fromCm(RoomFeatureKind::Bar, ['Bar 1'], FeatureShape::Rectangle, 430, 153, 40, 3, 0, 1.0),
            FeatureMark::fromCm(RoomFeatureKind::Bar, ['Bar 2'], FeatureShape::Rectangle, 559, 153, 40, 3, 0, 1.0),
        ];
        $sheet = new Sheet(600.0, 400.0, 126.0, 836.0, 6.0);
        $bands = new Bands(-80.0, 480.0, [], false);

        [$first, $later] = new FeatureChips($features, $labels, [], $sheet, $bands, keyed: true)->place();
        [$unkeyedFirst, $unkeyedLater] = new FeatureChips($features, $labels, [], $sheet, $bands)->place();

        self::assertSame(['margin', 'band'], [$first->where, $later->where]);
        self::assertTrue($later->fits);
        self::assertSame(['margin', 'margin'], [$unkeyedFirst->where, $unkeyedLater->where], 'a sheet that is not keyed keeps sc-110753\'s search ahead');
        self::assertNotEquals($first->leader, $unkeyedFirst->leader, 'the search ahead gives the first name another line');
    }

    #[Test]
    public function aPillarWhoseFirstSpotBesideCoversAWheelchairSpaceTakesTheNextSpotClearOfIt(): void
    {
        $pillar = $this->feature(RoomFeatureKind::Pillar, 300, 200, 30, 30);

        foreach ([false, true] as $keyed) {
            [$plain] = new FeatureChips([$pillar], [], [], $this->sheet(), keyed: $keyed)->place();
            $space = Box::around($plain->x, $plain->y, 44.0, 44.0);

            [$chip] = new FeatureChips([$pillar], [], [], $this->sheet(), keyed: $keyed, spaces: [$space])->place();

            self::assertSame('beside', $plain->where, 'with no space there, it sits just beside the pillar');
            self::assertSame('beside', $chip->where);
            self::assertFalse($chip->box()->crosses($space), 'the name covers the wheelchair space');
            self::assertLessThanOrEqual(44.01, $chip->box()->gapTo($pillar->box), 'still just beside the pillar');
        }
    }

    #[Test]
    public function aChipMayTouchAWheelchairSpacesEdge(): void
    {
        $pillar = $this->feature(RoomFeatureKind::Pillar, 300, 200, 30, 30);
        [$plain] = $this->place([$pillar]);
        $touching = new Box($plain->box()->x1, $plain->box()->y0 - 44.0, $plain->box()->x1 + 44.0, $plain->box()->y0);

        [$chip] = new FeatureChips([$pillar], [], [], $this->sheet(), spaces: [$touching])->place();

        self::assertSame([$plain->x, $plain->y], [$chip->x, $chip->y]);
    }

    #[Test]
    public function aPillarWhoseEverySpotWithin44PtCoversAWheelchairSpaceOrANameIsNamedInTheMarginWithItsLineAndDot(): void
    {
        $pillar = $this->feature(RoomFeatureKind::Pillar, 300, 200, 30, 30);
        $label = new Box(200.0, 240.0, 400.0, 256.0);
        $spaces = Vec\flat_map(Vec\range(0, 8), static fn (int $i): array => Vec\map(Vec\range(0, 5), static fn (int $j): Box => new Box(102.0 + 44 * $i, 90.0 + 44 * $j, 146.0 + 44 * $i, 134.0 + 44 * $j)));

        foreach ([false, true] as $keyed) {
            [$chip] = new FeatureChips([$pillar], [$label], [], $this->sheet(), keyed: $keyed, spaces: $spaces)->place();

            self::assertSame('margin', $chip->where);
            self::assertTrue($pillar->covers(Iter\last($chip->leader ?? []) ?? self::fail('no line')), 'the dot is on the pillar');
            foreach ($spaces as $space) {
                self::assertFalse($chip->box()->crosses($space), 'the name covers a wheelchair space');
            }
        }
    }

    #[Test]
    public function aMarginTooNarrowForTheNameReachesIntoThePapersLast12Pt(): void
    {
        $sheet = new Sheet(600.0, 400.0, 34.0, 842.0, 6.0);

        $chips = new FeatureChips([$this->bar(212)], $this->wallOfLabels(), [], $sheet)->place();

        self::assertGreaterThan(0.0, FeatureChips::overrun($chips, $sheet), 'so the plan is drawn smaller');
    }

    #[Test]
    public function aChipIsAsWideAsTheFontSetsItsName(): void
    {
        self::assertEqualsWithDelta(91.2, InstrumentSans::width('Champagne bar', 12.0), 0.1);
        self::assertEqualsWithDelta(34.3, InstrumentSans::width('Sortie', 12.0), 0.1);

        [$chip] = $this->place([FeatureMark::fromCm(RoomFeatureKind::Bar, ['Champagne bar'], FeatureShape::Rectangle, 300, 200, 200, 40, 0, 1.0)]);

        self::assertEqualsWithDelta(91.2 + 2 * FeatureChips::PAD, $chip->w, 0.1);
    }

    #[Test]
    public function aLetterTheFontLacksIsMeasuredAsTheFallbackSetsIt(): void
    {
        self::assertEqualsWithDelta(InstrumentSans::width('S', 12.0), InstrumentSans::width('Ś', 12.0), 0.001);
        self::assertEqualsWithDelta(9.0, InstrumentSans::width('Ŝ', 12.0), 0.001);
        self::assertEqualsWithDelta(9.0, InstrumentSans::width('½', 12.0), 0.001);
    }

    #[Test]
    public function anApostropheIsMeasuredAtTheFontsOwnAdvance(): void
    {
        self::assertEqualsWithDelta(3.07, InstrumentSans::width("'", 12.0), 0.01);
    }

    #[Test]
    public function aLongNameWrapsAtItsSpacesFrom132PtAndIsNeverCut(): void
    {
        $lines = FeatureChips::wrap('Zona de fotografía con los novios');

        self::assertGreaterThan(1, Iter\count($lines));
        self::assertSame('Zona de fotografía con los novios', Str\join($lines, ' '));
        foreach ($lines as $line) {
            self::assertLessThanOrEqual(FeatureChips::MOST, InstrumentSans::width($line, 12.0));
        }
    }

    /**
     * @param list<FeatureMark> $features
     * @param list<Box>         $labels
     *
     * @return list<Chip>
     */
    private function place(array $features, array $labels = []): array
    {
        return new FeatureChips($features, $labels, [], $this->sheet())->place();
    }

    private function sheet(): Sheet
    {
        return new Sheet(600.0, 400.0, 120.0, 842.0, 6.0);
    }

    /** @return list<Box> tables' names wall to wall, 24 pt apart, so no name fits in the room and a line passes only between them */
    private function wallOfLabels(float $from = 2.0): array
    {
        return Vec\map(Vec\range(0, 16), static fn (int $i): Box => new Box($from, $i * 24.0, 598.0, $i * 24.0 + 16.0));
    }

    private function exitOnTheLeftWall(): FeatureMark
    {
        return $this->feature(RoomFeatureKind::Exit, 4, 212, 40, 8, rotation: 90);
    }

    /** @param list<Box> $labels */
    private function assertLineClear(Chip $chip, array $labels): void
    {
        foreach ($chip->segments() as $line) {
            foreach ($labels as $label) {
                self::assertFalse($line->cuts($label), 'the line runs through a table\'s name');
            }
        }
    }

    /** A 200 pt bar $depth tenths of a point deep, its name one line 16 pt tall. */
    private function deep(int $depth): FeatureMark
    {
        return FeatureMark::fromCm(RoomFeatureKind::Bar, ['Bar'], FeatureShape::Rectangle, 3000, 1000, 2000, $depth, 0, 0.1);
    }

    private function bar(int $y): FeatureMark
    {
        return $this->feature(RoomFeatureKind::Bar, 60, $y, 40, 3);
    }

    private function feature(RoomFeatureKind $kind, int $x, int $y, int $w, int $l, FeatureShape $shape = FeatureShape::Rectangle, int $rotation = 0): FeatureMark
    {
        return FeatureMark::fromCm($kind, [Str\capitalize($kind->value)], $shape, $x, $y, $w, $l, $rotation, 1.0);
    }
}
