<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\Print\InstrumentSans;
use App\Domain\Seating\Print\ItemReferences;
use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Chip;
use App\Domain\Seating\Print\Model\FeatureMark;
use App\Domain\Seating\Print\Model\Key;
use App\Domain\Seating\Print\Model\MatchLine;
use App\Domain\Seating\Print\Model\PartPage;
use App\Domain\Seating\Print\Model\PlanItem;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Ref;
use App\Domain\Seating\Print\Model\Segment;
use App\Domain\Seating\Print\Model\Solid;
use App\Domain\Seating\Print\Model\Wording;
use App\Domain\Seating\Print\PartedSheet;
use App\Domain\Seating\Print\PlanKey;
use App\Enum\FeatureShape;
use App\Enum\RoomFeatureKind;
use App\Enum\TableShape;
use Closure;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

/** How a plan too dense for one page is cut into parts (sc-124567), the same in every language (sc-144352), each part page naming the features it draws (sc-145401). */
final class PartedSheetTest extends TestCase
{
    #[Test]
    public function aWideRoomSplitsSideBySideAndASeatOnTheEdgeBelongsToTheEarlierLetter(): void
    {
        [$cols, $rows, $pages] = $this->parted(2000, 1000, [[1000.0, 500.0], [400.0, 300.0], [1600.0, 700.0]]);

        self::assertSame([2, 1], [$cols, $rows]);
        self::assertSame(['A', 'B'], Vec\map($pages, static fn (PartPage $page): string => $page->cell->letter));
        self::assertSame(['s1', 's2'], Vec\map($pages[0]->own, static fn (PlanItem $item): string => $item->id));
        self::assertSame(['s3'], Vec\map($pages[1]->own, static fn (PlanItem $item): string => $item->id));
    }

    #[Test]
    public function aLongRoomSplitsOneAboveTheOtherOnUprightPagesWithAMatchLineEach(): void
    {
        [$cols, $rows, $pages] = $this->parted(1000, 3000, [[500.0, 400.0], [500.0, 2600.0]]);

        self::assertSame([1, 2], [$cols, $rows]);
        foreach ($pages as $page) {
            self::assertFalse($page->landscape());
            self::assertCount(1, $page->matches);
        }
        self::assertSame('B', $pages[0]->matches[0]->letter);
        self::assertSame('A', $pages[1]->matches[0]->letter);
    }

    #[Test]
    public function everyPartPageDrawsAtOneScaleAndEachItemsReferenceStaysOnItsOwnPage(): void
    {
        $at = Vec\map(Vec\range(0, 19), static fn (int $n): array => [100.0 + 190.0 * ($n % 10), 200.0 + 600.0 * Math\div($n, 10)]);
        [, , $pages] = $this->parted(2000, 1000, $at);

        self::assertCount(1, Dict\unique(Vec\map($pages, static fn (PartPage $page): string => (string) $page->fit->s)));
        $placed = Vec\flat_map($pages, static fn (PartPage $page): array => Vec\map($page->refs, static fn ($ref): string => $ref->id));
        self::assertCount(20, $placed);
        self::assertCount(20, Dict\unique($placed));
        foreach ($pages as $page) {
            foreach ($page->refs as $ref) {
                self::assertTrue($ref->fits);
            }
        }
    }

    #[Test]
    public function aLanguageWhoseKeysTakeMoreRoomCutsThePlanTheSameWhicheverLanguageReadsIt(): void
    {
        $at = Vec\map(Vec\range(0, 19), static fn (int $n): array => [100.0 + 190.0 * ($n % 10), 200.0 + 600.0 * Math\div($n, 10)]);
        [$cols, , $alone] = $this->sheet(2000, 1000, $at, []) ?? self::fail('refused');
        $wordy = /** @param list<PlanItem> $own */ static fn (array $own, float $px, float $w, float $h, float $from): Key => self::widened(PlanKey::of($own, [], $px, $w, $h, $from, [], 'Sin sección', 'Mesas, filas y asientos sueltos', 'es'), Iter\count($own) <= 5);

        $first = $this->sheet(2000, 1000, $at, [$wordy]);
        $second = $this->sheet(2000, 1000, $at, [$wordy], true);

        self::assertSame(2, $cols);
        self::assertNotNull($first);
        self::assertNotNull($second);
        self::assertGreaterThan(Iter\count($alone), Iter\count($first[2]), 'a key that holds only 5 items asks for more parts');
        self::assertSame([$first[0], $first[1]], [$second[0], $second[1]], 'the same grid');
        self::assertSame(
            Vec\map($first[2], static fn (PartPage $page): array => [$page->cell->letter, (string) $page->fit->s, Vec\map($page->own, static fn (PlanItem $item): string => $item->id)]),
            Vec\map($second[2], static fn (PartPage $page): array => [$page->cell->letter, (string) $page->fit->s, Vec\map($page->own, static fn (PlanItem $item): string => $item->id)]),
            'each part holds the same items at the same scale',
        );
    }

    #[Test]
    public function aPlanOneLanguageCannotKeyIsRefusedWhicheverLanguageReadsIt(): void
    {
        $at = Vec\map(Vec\range(0, 19), static fn (int $n): array => [100.0 + 190.0 * ($n % 10), 200.0 + 600.0 * Math\div($n, 10)]);
        $never = /** @param list<PlanItem> $own */ static fn (array $own, float $px, float $w, float $h, float $from): Key => self::widened(PlanKey::of($own, [], $px, $w, $h, $from, [], 'Sans section', 'Tables, rangées et places seules', 'fr'), false);

        self::assertNotNull($this->sheet(2000, 1000, $at, []));
        self::assertNull($this->sheet(2000, 1000, $at, [$never]));
        self::assertNull($this->sheet(2000, 1000, $at, [$never], true));
    }

    #[Test]
    public function anExitOnTheSharedEdgeIsNamedWithItsNameOnBothPartsABarOnlyOnItsOwnAndAPillarPastTheMatchLineIsGreyThere(): void
    {
        $features = [
            FeatureMark::fromCm(RoomFeatureKind::Exit, ['Exit', 'Garden exit'], FeatureShape::Rectangle, 1000, 15, 200, 30, 0, 1.0),
            FeatureMark::fromCm(RoomFeatureKind::Bar, ['Bar'], FeatureShape::Rectangle, 1600, 500, 300, 100, 0, 1.0),
            FeatureMark::fromCm(RoomFeatureKind::Pillar, ['Pillar'], FeatureShape::Oval, 1015, 500, 20, 20, 0, 1.0),
        ];
        [$cols, $rows, $pages] = $this->sheet(2000, 1000, self::seats(), [], features: $features) ?? self::fail('refused');

        self::assertSame([2, 1], [$cols, $rows]);
        [$a, $b] = $pages;
        self::assertSame([['Exit', 'Garden exit']], Vec\map($a->chips, static fn (Chip $chip): array => $chip->lines), 'Part A names the Exit by its piece, "Exit" over its name');
        self::assertSame([['Exit', 'Garden exit'], ['Bar'], ['Pillar']], Vec\map($b->chips, static fn (Chip $chip): array => $chip->lines), 'Part B names the Exit, the Bar inside it and the Pillar just inside it');
        self::assertSame([2], $a->greyFeatures, 'Part A shows the Pillar only past its match line, grey');
        self::assertSame([], $b->greyFeatures);
        foreach ($pages as $page) {
            $this->assertNamesClear($page);
        }
    }

    #[Test]
    public function aPlanInPartsWithNoFeaturesNamesNothingAndGreysNothing(): void
    {
        [, , $pages] = $this->parted(2000, 1000, self::seats());

        foreach ($pages as $page) {
            self::assertSame([], $page->chips);
            self::assertSame([], $page->greyFeatures);
        }
    }

    #[Test]
    public function aNameOneLanguageCannotPlaceOnAnyGridIsRefusedWhicheverLanguageReadsIt(): void
    {
        $long = FeatureMark::fromCm(RoomFeatureKind::Stage, ['Stage'], FeatureShape::Rectangle, 1000, 500, 1800, 900, 0, 1.0);
        $wide = FeatureMark::fromCm(RoomFeatureKind::Stage, [Str\repeat('W', 100)], FeatureShape::Rectangle, 1000, 500, 1800, 900, 0, 1.0);
        $keyAt = /** @param list<PlanItem> $own */ static fn (array $own, float $px, float $w, float $h, float $from): Key => PlanKey::of($own, [], $px, $w, $h, $from, [], 'Sin sección', 'Mesas, filas y asientos sueltos', 'es');

        self::assertNotNull($this->sheet(2000, 1000, self::seats(), [], features: [$long]));
        self::assertNull($this->sheet(2000, 1000, self::seats(), [[$keyAt, [$wide]]], features: [$long]));
        self::assertNull($this->sheet(2000, 1000, self::seats(), [[$keyAt, [$wide]]], true, [$long]));
    }

    /** @return iterable<string, array{int, int, float, float, list<int>}> */
    public static function onACut(): iterable
    {
        yield 'an upright cut' => [2000, 1000, 1000.0, 500.0, [2, 1]];
        yield 'a level cut' => [1000, 3000, 500.0, 1500.0, [1, 2]];
    }

    /** @param list<int> $grid */
    #[Test]
    #[DataProvider('onACut')]
    public function aTableCentredOnACutKeepsItsReferenceInsideTheEarlierPartAndItsItemsEndAtTheStrip(int $roomW, int $roomL, float $x, float $y, array $grid): void
    {
        $wide = $roomW >= $roomL;
        $at = Vec\map(Vec\range(0, 19), static fn (int $n): array => $wide
            ? [100.0 + 190.0 * ($n % 10), 200.0 + 600.0 * Math\div($n, 10)]
            : [200.0 + 600.0 * Math\div($n, 10), 100.0 + 290.0 * ($n % 10)]);
        [$cols, $rows, $pages] = $this->sheet($roomW, $roomL, $at, [], table: [$x, $y]) ?? self::fail('refused');

        self::assertSame($grid, [$cols, $rows]);
        [$first, $second] = $pages;
        self::assertContains('t1', Vec\map($first->own, static fn (PlanItem $item): string => $item->id), 'the earlier letter owns a table on the cut');
        self::assertContains('t1', Vec\map($second->grey, static fn (PlanItem $item): string => $item->id), 'the next part draws it grey');
        $centre = $first->fit->at($x, $y);
        self::assertGreaterThan(
            $wide ? $first->part->x1 + PartedSheet::BLEED : $first->part->y1 + PartedSheet::BLEED,
            ($wide ? $centre->x : $centre->y) + 150 * $first->fit->s,
            'its chairs reach past the strip at this scale',
        );
        $table = Iter\search($first->refs, static fn (Ref $ref): bool => 't1' === $ref->id) ?? self::fail('no reference');
        self::assertFalse($table->inside, 'labelled beside it, not on its top across the cut');
        foreach ($pages as $page) {
            $this->assertReferencesInPart($page);
            $this->assertMatchNamesClear($page);
            $this->assertOwnItemsEndAtTheStrip($page);
        }
        $placed = Vec\flat_map($pages, static fn (PartPage $page): array => Vec\map($page->refs, static fn (Ref $ref): string => $ref->id));
        self::assertCount(21, Dict\unique($placed));
        self::assertCount(21, $placed, 'each reference on one page');
    }

    #[Test]
    public function aMatchLinesNameAlongAnEdgeFullOfThePartsSeatsTakesTheFirstSpotClearOfTheReferences(): void
    {
        $edge = Vec\map(Vec\range(0, 9), static fn (int $n): array => [998.0, 50.0 + 100.0 * $n]);
        $sheet = $this->sheet(2000, 1000, [...self::seats(), ...$edge], []) ?? self::fail('refused');
        [$cols, $rows, $pages] = $sheet;

        self::assertSame([2, 1], [$cols, $rows], 'the grid main chooses');
        $a = $pages[0];
        self::assertCount(1, $a->matches);
        $this->assertMatchNamesClear($a);
        $spots = $this->spotsOf($a, $a->matches[0]);
        $seats = Vec\map($a->own, static fn (PlanItem $item): Box => PartedSheet::onPaper(Box::around($item->x, $item->y, 44.0, 44.0), $a->fit));
        foreach ($spots as $spot) {
            self::assertTrue(Iter\any($seats, $spot->crosses(...)), 'every spot along the edge has one of Part A\'s seats under it');
        }
        $first = Iter\search($spots, fn (Box $spot): bool => $this->clearOfReferences($a, $spot)) ?? self::fail('no spot');
        self::assertEqualsWithDelta($first->y0, $this->matchBoxOf($a->matches[0])->y0, 0.01, 'the first spot clear of the references, a seat under it or not');
    }

    private function assertReferencesInPart(PartPage $page): void
    {
        foreach ($page->refs as $ref) {
            $what = 'Part ' . $page->cell->letter . ' ' . $ref->text;
            if ($page->frame->x0 < $page->part->x0) {
                self::assertGreaterThanOrEqual($page->part->x0, $ref->box->x0, $what);
            }
            if ($page->frame->x1 > $page->part->x1) {
                self::assertLessThanOrEqual($page->part->x1, $ref->box->x1, $what);
            }
            if ($page->frame->y0 < $page->part->y0) {
                self::assertGreaterThanOrEqual($page->part->y0, $ref->box->y0, $what);
            }
            if ($page->frame->y1 > $page->part->y1) {
                self::assertLessThanOrEqual($page->part->y1, $ref->box->y1, $what);
            }
        }
    }

    private function assertMatchNamesClear(PartPage $page): void
    {
        foreach ($page->matches as $match) {
            $box = $this->matchBoxOf($match);
            self::assertTrue($this->clearOfReferences($page, $box), 'Part ' . $page->cell->letter . ': the name of Part ' . $match->letter . ' over a reference or its line');
            foreach ($page->chips as $chip) {
                self::assertFalse($box->crosses($chip->box()), 'Part ' . $page->cell->letter . ': the name of Part ' . $match->letter . ' over a feature\'s name');
            }
        }
    }

    private function assertOwnItemsEndAtTheStrip(PartPage $page): void
    {
        $edge = $page->frame->grown(2.0);
        self::assertSame(
            [
                $page->frame->x0 < $page->part->x0 ? $edge->x0 : 0.0,
                $page->frame->y0 < $page->part->y0 ? $edge->y0 : 0.0,
                $page->frame->x1 > $page->part->x1 ? $edge->x1 : $page->w,
                $page->frame->y1 > $page->part->y1 ? $edge->y1 : $page->h,
            ],
            [$page->reach->x0, $page->reach->y0, $page->reach->x1, $page->reach->y1],
            'Part ' . $page->cell->letter . ': its own items end 2 pt past a strip, and at the paper by an outer wall',
        );
    }

    private function clearOfReferences(PartPage $page, Box $box): bool
    {
        $wide = $box->grown(1.0);

        return !Iter\any($page->refs, static fn (Ref $ref): bool => $wide->crosses($ref->box))
            && !Iter\any($page->refs, static fn (Ref $ref): bool => Iter\any(Segment::path($ref->leader ?? []), static fn (Segment $line): bool => $line->cuts($wide)));
    }

    /** @return list<Box> where a match line's name may sit, in the order tried along its edge */
    private function spotsOf(PartPage $page, MatchLine $match): array
    {
        $box = $this->matchBoxOf($match);
        $off = PartedSheet::BLEED / 2;

        $outward = $match->upright ? $match->from->x >= $page->part->x1 - 0.01 : $match->from->y >= $page->part->y1 - 0.01;
        $across = $outward ? $off : -$off;

        return Vec\map([0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9], static function (float $t) use ($match, $box, $across): Box {
            $x = $match->from->x + ($match->to->x - $match->from->x) * $t + ($match->upright ? $across : 0.0);
            $y = $match->from->y + ($match->to->y - $match->from->y) * $t + ($match->upright ? 0.0 : $across);

            return Box::around($x, $y, $box->x1 - $box->x0, $box->y1 - $box->y0);
        });
    }

    private function matchBoxOf(MatchLine $match): Box
    {
        $half = InstrumentSans::width('Part ' . $match->letter, PartedSheet::MATCH_PT) * 1.04 / 2 + 2;

        return $match->upright ? Box::around($match->label->x, $match->label->y, PartedSheet::MATCH_PT, 2 * $half) : Box::around($match->label->x, $match->label->y, 2 * $half, PartedSheet::MATCH_PT);
    }

    /** @return list<array{float, float}> */
    private static function seats(): array
    {
        return Vec\map(Vec\range(0, 19), static fn (int $n): array => [100.0 + 190.0 * ($n % 10), 200.0 + 600.0 * Math\div($n, 10)]);
    }

    /** No name covers a reference, a reference's line, another name or its line, a match line's name or the key plan, and none sits in a strip past a match line. */
    private function assertNamesClear(PartPage $page): void
    {
        $part = $page->part;
        $frame = $page->frame;
        $strips = Vec\filter([
            new Box($frame->x0, $frame->y0, $frame->x1, $part->y0),
            new Box($frame->x0, $part->y1, $frame->x1, $frame->y1),
            new Box($frame->x0, $frame->y0, $part->x0, $frame->y1),
            new Box($part->x1, $frame->y0, $frame->x1, $frame->y1),
        ], static fn (Box $one): bool => $one->x1 - $one->x0 > 0.5 && $one->y1 - $one->y0 > 0.5);
        $matchNames = Vec\map($page->matches, static function (MatchLine $match): Box {
            $half = InstrumentSans::width('Part ' . $match->letter, PartedSheet::MATCH_PT) * 1.04 / 2 + 2;

            return $match->upright ? Box::around($match->label->x, $match->label->y, PartedSheet::MATCH_PT, 2 * $half) : Box::around($match->label->x, $match->label->y, 2 * $half, PartedSheet::MATCH_PT);
        });
        $refLines = Vec\flat_map($page->refs, static fn ($ref): array => Segment::path($ref->leader ?? []));
        foreach ($page->chips as $n => $chip) {
            $box = $chip->box();
            $what = $page->cell->letter . ' ' . $chip->lines[0];
            self::assertTrue($chip->fits, $what);
            self::assertFalse($box->crosses($page->keyPlan), $what . ' over the key plan');
            self::assertLessThanOrEqual($page->fit->right(), $box->x1, $what . ' over the key');
            foreach ([...$strips, ...$matchNames, ...Vec\map($page->refs, static fn ($ref): Box => $ref->box)] as $one) {
                self::assertFalse($box->crosses($one), $what . ' over a strip, a match line\'s name or a reference');
            }
            foreach ($refLines as $line) {
                self::assertFalse($line->cuts($box), $what . ' over a reference\'s line');
            }
            foreach ($page->chips as $m => $other) {
                if ($m !== $n) {
                    self::assertFalse($box->crosses($other->box()), $what . ' over another name');
                }
            }
        }
    }

    private static function widened(Key $key, bool $fits): Key
    {
        return new Key($key->px, $key->lead, $key->x0 - 40.0, $key->y0, $key->w + 40.0, $key->refW, $key->nameW, $key->countW, $key->colW, $key->cols, $key->rows, $fits);
    }

    /**
     * @param list<array{float, float}> $at
     *
     * @return array{int, int, list<PartPage>}
     */
    private function parted(int $roomW, int $roomL, array $at): array
    {
        return $this->sheet($roomW, $roomL, $at, []) ?? self::fail('refused');
    }

    /**
     * @param list<array{float, float}>                                                                                                                         $at
     * @param list<Closure(list<PlanItem>, float, float, float, float): Key|array{Closure(list<PlanItem>, float, float, float, float): Key, list<FeatureMark>}> $others   other languages' keys, beside English's, each with its features' names where they differ
     * @param list<FeatureMark>                                                                                                                                 $features in centimetres, named in English
     * @param ?array{float, float}                                                                                                                              $table    a round table of 2.4 m and 12 chairs, centred here
     *
     * @return ?array{int, int, list<PartPage>}
     */
    private function sheet(int $roomW, int $roomL, array $at, array $others, bool $otherReads = false, array $features = [], ?array $table = null): ?array
    {
        $items = Vec\map_with_key($at, static fn (int $n, array $xy): PlanItem => new PlanItem('s' . ($n + 1), null, 'Seat ' . ($n + 1), 'Seat ' . ($n + 1), null, $xy[0], $xy[1], 0, 0, 0, [new Point(0.0, 0.0)], '0/1'));
        $solids = Dict\from_entries(Vec\map($items, static fn (PlanItem $item): array => [$item->id, Solid::boxed(Box::around($item->x, $item->y, 44.0, 44.0))]));
        if (null !== $table) {
            $chairs = Vec\map(Vec\range(0, 11), static fn (int $n): Point => new Point(150.0 * Math\cos($n * Math\PI / 6), 150.0 * Math\sin($n * Math\PI / 6)));
            $items = [new PlanItem('t1', TableShape::Round, 'Table 1', 'Table 1', null, $table[0], $table[1], 0, 240, 240, $chairs, '0/12'), ...$items];
            $solids['t1'] = Solid::round($table[0], $table[1], 172.0);
        }
        $refs = ItemReferences::of($items, 'en');
        $english = new Wording($items, $refs, static fn (array $own, float $px, float $w, float $h, float $from): Key => PlanKey::of($own, $refs, $px, $w, $h, $from, [], 'No section', 'Tables, rows and seats', 'en'), $features);
        $wordings = [];
        foreach ($others as $other) {
            [$keyAt, $named] = \is_array($other) ? $other : [$other, $features];
            $wordings[] = new Wording($items, $refs, $keyAt, $named);
        }
        $sheet = new PartedSheet(
            $otherReads ? [...$wordings, $english] : [$english, ...$wordings],
            $solids,
            $roomW,
            $roomL,
            static fn (float $w): float => 92.0,
            static fn (float $w): float => 108.0,
            static fn (string $letter): string => 'Part ' . $letter,
        );

        return $sheet->layout(595.28, 841.89);
    }
}
