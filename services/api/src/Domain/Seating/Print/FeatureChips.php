<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\Bands;
use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Chip;
use App\Domain\Seating\Print\Model\FeatureMark;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Segment;
use App\Domain\Seating\Print\Model\Sheet;
use App\Domain\Seating\Print\Model\Solid;
use App\Enum\RoomFeatureKind;
use Closure;
use Generator;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

/** Where each feature's name goes on the printed Floor plan, in points from the room's inside top-left, as the design demo's printFeatures.ts places it. */
final readonly class FeatureChips
{
    public const float LINE = 13.0;

    public const float PAD = 4.0;

    public const float MOST = 132.0;

    public const float EXIT_MARK = 13.0;

    public const float MARGIN_GAP = 8.0;

    private const float STEP = 6.0;

    public const array RINGS = [3.0, 22.0, 44.0];

    private const float BAND_GAP = 4.0;

    private const float BAND_STEP = 2.0;

    private const float BAND_REACH = 120.0;

    private const float RESUME = 3.0;

    /** @var list<Box> */
    private array $labels;

    /** @var list<Box> */
    private array $exits;

    /** @var list<Point> */
    private array $middles;

    /** @var list<Point> where each feature's line would end with no other name placed yet */
    private array $firstDots;

    private string $scene;

    /**
     * @param list<FeatureMark> $features
     * @param list<Box>         $labels    the words of every table's, row's and seat's name and count, without their white sides
     * @param list<Solid>       $furniture
     * @param list<Box>         $spaces    every table's wheelchair space, which no name may cover (sc-126585)
     */
    public function __construct(
        private array $features,
        array $labels,
        private array $furniture,
        private Sheet $sheet,
        private ?Bands $bands = null,
        private ChipMemo $memo = new ChipMemo(),
        private bool $keyed = false,
        private array $spaces = [],
    ) {
        $this->scene = ChipMemo::key($features, $labels, $furniture, $sheet, $spaces);
        $this->labels = Vec\map($labels, static fn (Box $box): Box => $box->grown(2.0));
        $this->exits = Vec\map(Vec\filter($features, static fn (FeatureMark $one): bool => RoomFeatureKind::Exit === $one->kind), static fn (FeatureMark $one): Box => $one->box);
        $this->middles = Vec\map($features, static fn (FeatureMark $one): Point => new Point($one->x, $one->y));
        $this->firstDots = Vec\map($features, fn (FeatureMark $one): Point => $this->dots($one, $this->labels)->current() ?? new Point($one->x, $one->y));
    }

    /** @return list<string> wrapped at its spaces from 132 pt; a word wider than that keeps a line of its own */
    public static function wrap(string $words): array
    {
        $lines = [];
        foreach (Str\split($words, ' ') as $word) {
            $last = Iter\last($lines);
            if (null !== $last && InstrumentSans::width($last . ' ' . $word, 12.0) <= self::MOST) {
                $lines[Iter\count($lines) - 1] = $last . ' ' . $word;
            } else {
                $lines[] = $word;
            }
        }

        return $lines;
    }

    /** @param list<Chip> $chips */
    public static function overrun(array $chips, Sheet $sheet): float
    {
        $over = 0.0;
        foreach ($chips as $one) {
            $over = Math\maxva($over, Sheet::PRINTABLE - ($sheet->left + $one->box()->x0), $sheet->left + $one->box()->x1 - $sheet->rightEdge());
        }

        return $over;
    }

    /** @return list<Chip> one per feature, in the features' order: first every name on or just beside its feature, never over a wheelchair space (over furniture only when no clear spot is there and the sheet is not keyed), then the margin's, each taking the first clear line that leaves every later margin name one, or on a keyed sheet its first clear line, a later name left none going to a band */
    public function place(): array
    {
        $sizes = Vec\map($this->features, static fn (FeatureMark $feature): array => [$feature->chipWidth(), $feature->chipHeight()]);
        $chips = $this->memo->of($this->scene, function () use ($sizes): array {
            $chips = [];
            $strips = [];
            foreach ($this->features as $index => $feature) {
                [$w, $h] = $sizes[$index];
                $near = $this->nearby($feature, $index, $w, $h, $strips, ...Vec\values($chips));
                if (null !== $near) {
                    [$chips[$index], $strip] = $near;
                    $strips = null === $strip ? $strips : [...$strips, $strip];
                }
            }

            return $chips;
        });

        $waiting = Vec\filter(Vec\keys($this->features), static fn (int $index): bool => !isset($chips[$index]));
        $known = [];
        foreach ($waiting as $at => $index) {
            $later = Vec\slice($waiting, $at + 1);
            $placed = Vec\values($chips);
            [$chip, $known] = $this->memo->of(ChipMemo::key($this->scene, $index, $later, $known, $placed), fn (): array => $this->inMargin($index, $sizes, $later, $known, ...$placed));
            if (null !== $this->bands && (!$chip->fits || self::overrun([$chip], $this->sheet) > 0)) {
                $chip = $this->inBand($index, $this->bands, $sizes[$index][0], $sizes[$index][1], ...Vec\values($chips)) ?? $chip;
            }
            $chips[$index] = $chip;
        }

        return Vec\map(Vec\keys($this->features), static fn (int $index): Chip => $chips[$index]);
    }

    /**
     * @param list<Box> $strips
     *
     * @return array{Chip, ?Box}|null
     */
    private function nearby(FeatureMark $feature, int $index, float $w, float $h, array $strips, Chip ...$placed): ?array
    {
        $on = RoomFeatureKind::Exit === $feature->kind ? [] : self::onFeature($feature, $w, $h);
        $room = new Box(0.0, 0.0, $this->sheet->roomW, $this->sheet->roomH);
        $rings = Vec\map(self::RINGS, fn (float $gap): array => self::beside($feature, $w, $h, $gap, $room, $room, $this->furniture, $this->sheet->holds(...)));
        $tiers = [[$on, true, 'on'], ...Vec\map($rings, static fn (array $spots): array => [$spots, true, 'beside'])];
        if (!$this->keyed) {
            $tiers = [...$tiers, [$on, false, 'on'], ...Vec\map($rings, static fn (array $spots): array => [$spots, false, 'beside'])];
        }

        foreach ($tiers as [$spots, $strict, $where]) {
            foreach ($spots as $at) {
                $box = Box::around($at->x, $at->y, $w, $h);
                if (!$this->clear($box, Vec\values($placed), $index) || ($strict && !self::offFurniture($box, $this->furniture, $this->exits)) || Iter\any($strips, $box->crosses(...))) {
                    continue;
                }
                $strip = 'on' === $where ? null : $this->clearStrip($box, $feature, ...$placed);
                if ('beside' === $where && null === $strip) {
                    continue;
                }

                return [new Chip($feature->kind, $feature->lines, $at->x, $at->y, $w, $h, $where, null, true), $strip];
            }
        }

        return null;
    }

    /** @return ?Box the strip from a chip just beside its feature to a part of the feature no name covers, with no name across it; null when the chip is not just beside */
    private function clearStrip(Box $box, FeatureMark $feature, Chip ...$placed): ?Box
    {
        return self::besideStrip($box, $feature->box, [...Vec\map($this->labels, static fn (Box $label): Box => $label->grown(-2.0)), ...Vec\map($placed, static fn (Chip $one): Box => $one->box())]);
    }

    /**
     * @param list<Box> $names
     *
     * @return ?Box the strip from a chip just beside its feature's box to a part of it none of the names covers, with no name across it; null when the chip is not just beside
     */
    public static function besideStrip(Box $box, Box $own, array $names): ?Box
    {
        if ($box->gapTo($own) > self::RINGS[2] + 0.01) {
            return null;
        }

        foreach ($own->uncovered(...$names) as $part) {
            $strip = $box->stripTo($part);
            if (!Iter\any($names, $strip->crosses(...))) {
                return $strip;
            }
        }

        return null;
    }

    /**
     * @param list<array{float, float}> $sizes
     * @param list<int>                 $later
     * @param array<int, ?Chip>         $known each later margin name's first clear line with these names placed, where already found
     *
     * @return array{Chip, array<int, ?Chip>} the name, and each later one's first clear line with it placed too, where found on the way
     */
    private function inMargin(int $index, array $sizes, array $later, array $known, Chip ...$placed): array
    {
        $feature = $this->features[$index];
        [$w, $h] = $sizes[$index];
        if ($this->keyed) {
            return [$this->clearLines($index, $w, $h, ...$placed)->current() ?? $this->pastFewestNames($index, $w, $h, ...$placed), []];
        }
        $lineBefore = function (int $other) use (&$known, $sizes, $placed): ?Chip {
            if (!Iter\contains_key($known, $other)) {
                $known[$other] = $this->firstClearLine($other, $sizes, ...$placed);
            }

            return $known[$other];
        };
        $first = null;

        foreach ($this->clearLines($index, $w, $h, ...$placed) as $chip) {
            $first ??= $chip;
            $after = [...$placed, $chip];
            $next = [];
            if (Iter\all($later, function (int $other) use ($lineBefore, $chip, $sizes, $after, &$next): bool {
                $had = $lineBefore($other);
                $next[$other] = null === $had || self::apart($had, $chip) ? $had : $this->firstClearLine($other, $sizes, ...$after);

                return null === $had || null !== $next[$other];
            })) {
                return [$chip, $next];
            }
        }

        if (null !== $first) {
            return [$first, []];
        }

        return [$this->pastFewestNames($index, $w, $h, ...$placed), []];
    }

    /** sc-111738 ('Decided, 3 Dec'): a name a side margin could hold only by drawing the plan smaller, in the band above or below the plan, the nearer to the feature first (above when tied), with its line and dot, at most four right-angle bends, clear of every name, reference, chip, table and line */
    private function inBand(int $index, Bands $bands, float $w, float $h, Chip ...$placed): ?Chip
    {
        $feature = $this->features[$index];
        $taken = [...Vec\map($placed, static fn (Chip $one): Box => $one->box()->grown(2.0)), ...$bands->taken];
        $drawn = Vec\flat_map($placed, static fn (Chip $one): array => $one->segments());
        $solids = Vec\map(Vec\filter($this->furniture, static fn (Solid $one): bool => !$one->box->crosses($feature->box)), static fn (Solid $one): Box => $one->box);
        $walls = self::filed([...$this->labels, ...$taken, ...$solids, ...$this->middlesBut($index)]);
        $drawnNear = self::filedLines($drawn);
        $apart = static fn (Point ...$path): bool => Iter\all(Segment::path(Vec\values($path)), static fn (Segment $line): bool => Iter\all($drawnNear->near(ReferenceLines::boxOf($line, 0.0)), static fn (Segment $one): bool => !$line->near($one, MarginLine::APART)));
        $inRoom = [];
        $crowded = [];
        $left = Sheet::PRINTABLE - $this->sheet->left + $w / 2;
        $right = $this->sheet->rightEdge() - $this->sheet->left - $w / 2;
        if ($left > $right) {
            return null;
        }
        $dots = Vec\values($this->dots($feature, $this->boxes(...$placed)));
        $dots = [] === $dots ? [new Point($feature->x, $feature->y)] : $dots;
        $nearer = $feature->y <= $this->sheet->roomH - $feature->y;

        foreach ($bands->nearOnly ? [$nearer] : [$nearer, !$nearer] as $above) {
            $turnAt = $above ? -self::BAND_GAP / 2 : $this->sheet->roomH + self::BAND_GAP / 2;
            [$high, $low] = $above ? [$bands->top, $turnAt] : [$turnAt, $bands->foot];
            $reaches = static fn (Box $one): bool => $one->y1 > $high && $one->y0 < $low;
            $bandTaken = Vec\filter(Vec\map($taken, static fn (Box $one): Box => $one->grown(1.0)), $reaches);
            $bandLabels = Vec\filter($this->labels, $reaches);
            $bandDrawn = Vec\filter($drawn, static fn (Segment $one): bool => Math\maxva($one->from->y, $one->to->y) > $high - 2.0 && Math\minva($one->from->y, $one->to->y) < $low + 2.0);
            $bandWalls = self::filed(Vec\filter([...$this->labels, ...$taken, ...$solids, ...$this->middlesBut($index)], $reaches));
            $blockedFrom = [];
            $noWay = [];
            $ends = [];
            foreach (self::reach() as $shift) {
                foreach ($dots as $dot) {
                    $x = Math\minva(Math\maxva($dot->x + $shift, $left), $right);
                    $ends[] = [$x, $dot, Str\format('%F', $x), Str\format('%d %F %F %F', (int) $above, $x, $dot->x, $dot->y)];
                }
            }
            foreach ($this->bandRows($above, $bands, $h) as $row => $y) {
                $edge = $above ? $y + $h / 2 : $y - $h / 2;
                foreach ($ends as [$x, $dot, $column, $end]) {
                    if (($blockedFrom[$column] ?? \PHP_INT_MAX) <= $row || isset($noWay[$end])) {
                        continue;
                    }
                    $box = Box::around($x, $y, $w, $h);
                    if (Iter\any($bandTaken, $box->crosses(...))
                        || Iter\any($bandLabels, $box->crosses(...))
                        || Iter\any($bandDrawn, static fn (Segment $one): bool => $one->cuts($box->grown(2.0)))) {
                        continue;
                    }
                    $from = new Point($x, $edge);
                    $turn = new Point($x, $turnAt);
                    $paths = Math\abs($x - $dot->x) < 0.01
                        ? [[$from, $dot]]
                        : [[$from, $turn, new Point($dot->x, $turnAt), $dot], [$from, new Point($x, $dot->y), $dot]];
                    $noWay[$end] = true;
                    foreach ($paths as $route => $leader) {
                        $way = $route . ' ' . $end;
                        $inRoom[$way] ??= self::cutsNone($walls, $turn, ...Vec\slice($leader, 4 === Iter\count($leader) ? 2 : 1)) && $apart(...Vec\slice($leader, 1));
                        if (!$inRoom[$way] || isset($crowded[$way])) {
                            continue;
                        }
                        unset($noWay[$end]);
                        if (($blockedFrom[$column] ?? \PHP_INT_MAX) <= $row) {
                            continue;
                        }
                        if (!self::cutsNone($bandWalls, $from, $turn)) {
                            $blockedFrom[$column] = $row;
                            continue;
                        }
                        if ($apart($leader[0], $leader[1])) {
                            return new Chip($feature->kind, $feature->lines, $x, $y, $w, $h, 'band', $leader, true);
                        }
                        $crowded[$way] = true;
                    }
                }
            }
        }

        return null;
    }

    /** @param Grid<Box> $boxes */
    private static function cutsNone(Grid $boxes, Point ...$path): bool
    {
        foreach (Segment::path(Vec\values($path)) as $line) {
            foreach ($boxes->near(ReferenceLines::boxOf($line, 0.0)) as $one) {
                if ($line->cuts($one)) {
                    return false;
                }
            }
        }

        return true;
    }

    /**
     * @param list<Segment> $drawn
     *
     * @return Grid<Segment> filed as far out as a line keeps from another
     */
    private static function filedLines(array $drawn): Grid
    {
        /** @var Grid<Segment> $grid */
        $grid = new Grid();
        foreach ($drawn as $one) {
            $grid->add(ReferenceLines::boxOf($one, MarginLine::APART), $one);
        }

        return $grid;
    }

    /**
     * @param list<Box> $boxes
     *
     * @return Grid<Box>
     */
    private static function filed(array $boxes): Grid
    {
        /** @var Grid<Box> $grid */
        $grid = new Grid();
        foreach ($boxes as $one) {
            $grid->add($one, $one);
        }

        return $grid;
    }

    /** @return list<float> where a name of height $h may sit in a band, nearest the wall first */
    private function bandRows(bool $above, Bands $bands, float $h): array
    {
        $ys = [];
        if ($above) {
            for ($y = -self::BAND_GAP - $h / 2; $y - $h / 2 >= $bands->top; $y -= self::BAND_STEP) {
                $ys[] = $y;
            }
        } else {
            for ($y = $this->sheet->roomH + self::BAND_GAP + $h / 2; $y + $h / 2 <= $bands->foot; $y += self::BAND_STEP) {
                $ys[] = $y;
            }
        }

        return $ys;
    }

    /** @return list<float> how far across from its dot a band name may sit, straight above first */
    private static function reach(): array
    {
        $out = [0.0];
        for ($d = 3 * self::BAND_STEP; $d <= self::BAND_REACH; $d += 3 * self::BAND_STEP) {
            $out[] = $d;
            $out[] = -$d;
        }

        return $out;
    }

    /** Whether two margin names and their lines keep the room each would need with the other already placed. */
    private static function apart(Chip $one, Chip $other): bool
    {
        $clear = static fn (Chip $a, Chip $b): bool => !$a->box()->crosses($b->box()->grown(3.0))
            && Iter\all($a->route(), static fn (Segment $line): bool => !$line->cuts($b->box()->grown(2.0))
                && Iter\all($b->route(), static fn (Segment $drawn): bool => !$line->near($drawn, MarginLine::APART)));

        return $clear($one, $other) && $clear($other, $one);
    }

    /** @param list<array{float, float}> $sizes */
    private function firstClearLine(int $index, array $sizes, Chip ...$placed): ?Chip
    {
        return $this->clearLines($index, $sizes[$index][0], $sizes[$index][1], ...$placed)->current();
    }

    /** @return list<Box> round every other feature's middle and the point its own line would end on, as far out as a line keeps from a dot */
    private function middlesBut(int $own): array
    {
        $round = static fn (Point $at): Box => Box::around($at->x, $at->y, 2 * MarginLine::APART, 2 * MarginLine::APART);

        return Vec\flat_map(Vec\keys($this->features), fn (int $index): array => $own === $index ? [] : [$round($this->middles[$index]), $round($this->firstDots[$index])]);
    }

    /** @return list<Box> */
    private function boxes(Chip ...$placed): array
    {
        return [...$this->labels, ...Vec\map($placed, static fn (Chip $one): Box => $one->box()->grown(2.0))];
    }

    /** @param list<Chip> $placed */
    private function clear(Box $box, array $placed, int $own): bool
    {
        if (Iter\any($this->labels, $box->crosses(...)) || Iter\any($this->spaces, $box->crosses(...))) {
            return false;
        }

        foreach ($this->middles as $index => $middle) {
            if ($index !== $own && $box->crosses(Box::around($middle->x, $middle->y, 6.0, 6.0))) {
                return false;
            }
        }

        return Iter\all($placed, static fn (Chip $one): bool => !$box->crosses($one->box()->grown(2.0))
            && Iter\all($one->segments(), static fn (Segment $line): bool => !$line->cuts($box->grown(2.0))));
    }

    /**
     * @param list<Solid> $furniture
     * @param list<Box>   $exits
     */
    public static function offFurniture(Box $box, array $furniture, array $exits): bool
    {
        return Iter\all($furniture, static fn (Solid $one): bool => !$one->hits($box))
            && Iter\all($exits, static fn (Box $one): bool => !$box->crosses($one));
    }

    /** @param list<Solid> $furniture */
    private static function clearance(array $furniture, Point $at, float $w, float $h): float
    {
        $least = \INF;
        foreach ($furniture as $one) {
            $least = Math\minva($least, $one->gapTo(Box::around($at->x, $at->y, $w, $h)));
        }

        return $least;
    }

    /** @return list<Point> */
    public static function onFeature(FeatureMark $feature, float $w, float $h): array
    {
        $along = $feature->along();
        $spots = [];

        for ($d = 0.0; $d <= $feature->halfLength(); $d += 4) {
            foreach (0.0 === $d ? [1] : [1, -1] as $sign) {
                $at = new Point($feature->x + $sign * $d * $along->x, $feature->y + $sign * $d * $along->y);
                if ($feature->holds(Box::around($at->x, $at->y, $w, $h))) {
                    $spots[] = $at;
                }
            }
        }

        return $spots;
    }

    /** The side of an Exit's wall that faces into the room. */
    public static function inward(FeatureMark $feature, Box $room): string
    {
        $walls = ['right' => $feature->x - $room->x0, 'left' => $room->x1 - $feature->x, 'below' => $feature->y - $room->y0, 'above' => $room->y1 - $feature->y];
        $least = 'right';
        foreach ($walls as $side => $distance) {
            if ($distance < $walls[$least]) {
                $least = $side;
            }
        }

        return $least;
    }

    /**
     * @param Box                       $walls     what a name beside it stays inside, or sits just outside when the feature is against it: the room, or a part page's part
     * @param Box                       $room      the room, whose wall an Exit faces in from
     * @param list<Solid>               $furniture
     * @param (Closure(Box): bool)|null $fits      whether a name just outside the walls is on the sheet
     *
     * @return list<Point> an Exit's room side first, then inside before just outside the walls, then furthest from the furniture
     */
    public static function beside(FeatureMark $feature, float $w, float $h, float $gap, Box $walls, Box $room, array $furniture, ?Closure $fits = null): array
    {
        $box = $feature->box;
        $centre = $box->centre();
        $inside = static fn (float $x, float $y): Point => new Point(
            Math\minva(Math\maxva($x, $walls->x0 + 3 + $w / 2), $walls->x1 - 3 - $w / 2),
            Math\minva(Math\maxva($y, $walls->y0 + 3 + $h / 2), $walls->y1 - 3 - $h / 2),
        );
        $spots = [
            ['right', $inside($box->x1 + $gap + $w / 2, $centre->y), false],
            ['left', $inside($box->x0 - $gap - $w / 2, $centre->y), false],
            ['below', $inside($centre->x, $box->y1 + $gap + $h / 2), false],
            ['above', $inside($centre->x, $box->y0 - $gap - $h / 2), false],
        ];

        if (self::RINGS[0] === $gap) {
            $near = 1.5;
            $outside = [
                [$box->x0 - $walls->x0 < $near, new Point($walls->x0 - 4 - $w / 2, $centre->y)],
                [$walls->x1 - $box->x1 < $near, new Point($walls->x1 + 4 + $w / 2, $centre->y)],
                [$box->y0 - $walls->y0 < $near, new Point($centre->x, $walls->y0 - 4 - $h / 2)],
                [$walls->y1 - $box->y1 < $near, new Point($centre->x, $walls->y1 + 4 + $h / 2)],
            ];
            foreach ($outside as [$against, $at]) {
                if ($against) {
                    $spots[] = ['wall', $at, true];
                }
            }
        }

        $own = $box->grown(1.0);
        $spots = Vec\filter($spots, static fn (array $spot): bool => !Box::around($spot[1]->x, $spot[1]->y, $w, $h)->crosses($own)
            && (!$spot[2] || null === $fits || $fits(Box::around($spot[1]->x, $spot[1]->y, $w, $h))));
        $first = RoomFeatureKind::Exit === $feature->kind ? self::inward($feature, $room) : null;
        $spots = Vec\sort($spots, static fn (array $a, array $b): int => (((int) ($b[0] === $first)) <=> ((int) ($a[0] === $first)))
            ?: (((int) $a[2]) <=> ((int) $b[2]))
            ?: (self::clearance($furniture, $b[1], $w, $h) <=> self::clearance($furniture, $a[1], $w, $h)));

        return Vec\map($spots, static fn (array $spot): Point => $spot[1]);
    }

    /**
     * @param list<Box>                   $names
     * @param (Closure(Point): bool)|null $reaches whether the line can reach a point, running at least 3 pt from its last break; a point it cannot counts as covered
     *
     * @return Generator<int, Point, mixed, void> where a margin name's line may end, no name over it, in the order to try: the feature's middle, along its long side, the clear point on it nearest its middle, and only when no point on the feature is left, the clear point beside it nearest its middle
     */
    private function dots(FeatureMark $feature, array $names, ?Closure $reaches = null): Generator
    {
        $reaches ??= static fn (Point $dot): bool => true;
        $along = $feature->along();
        $half = $feature->halfLength();
        $parts = $feature->box->uncovered(...$names);
        $seen = static fn (Point $dot): bool => Iter\any($parts, static fn (Box $part): bool => $part->contains($dot));
        foreach ([0.0, 0.3, -0.3, 0.6, -0.6] as $t) {
            $dot = new Point($feature->x + $t * $half * $along->x, $feature->y + $t * $half * $along->y);
            if ($seen($dot) && !Iter\any($names, static fn (Box $one): bool => $one->contains($dot)) && $reaches($dot)) {
                yield $dot;
            }
        }
        $on = [] === $parts ? null : $this->nearestClear($feature, $names, true, static fn (Point $dot): bool => $seen($dot) && $reaches($dot));
        $at = $on ?? $this->nearestClear($feature, $names, false, $reaches);
        if (null !== $at) {
            yield $at;
        }
    }

    /**
     * @param list<Box>                   $names
     * @param (Closure(Point): bool)|null $seen  whether a point may take the dot: on the feature, a part of it no name covers, and a point the line reaches
     *
     * @return ?Point no name over it, nearest the feature's middle, on the feature or beside it, just off the edges of the names near it, looking further out until one is found
     */
    private function nearestClear(FeatureMark $feature, array $names, bool $onIt, ?Closure $seen = null): ?Point
    {
        $middle = new Point($feature->x, $feature->y);
        $room = new Box(0.0, 0.0, $this->sheet->roomW, $this->sheet->roomH);

        $by = self::RINGS[2];

        do {
            $reach = $feature->box->grown($by);
            $near = Vec\filter($names, $reach->crosses(...));
            $xs = [$middle->x, $feature->box->x0 + 0.5, $feature->box->x1 - 0.5, 0.5, $room->x1 - 0.5, ...Vec\flat_map($near, static fn (Box $one): array => [$one->x0 - 0.5, $one->x1 + 0.5])];
            $ys = [$middle->y, $feature->box->y0 + 0.5, $feature->box->y1 - 0.5, 0.5, $room->y1 - 0.5, ...Vec\flat_map($near, static fn (Box $one): array => [$one->y0 - 0.5, $one->y1 + 0.5])];
            $points = [];
            $distances = [];

            foreach ($xs as $x) {
                foreach ($ys as $y) {
                    $at = new Point($x, $y);
                    if ($room->contains($at) && $reach->contains($at) && $onIt === $feature->covers($at)) {
                        $points[] = $at;
                        $distances[] = ($x - $middle->x) ** 2 + ($y - $middle->y) ** 2;
                    }
                }
            }

            foreach (Vec\keys(Dict\sort($distances)) as $index) {
                $at = $points[$index];
                if (!Iter\any($near, static fn (Box $one): bool => $one->contains($at)) && (null === $seen || $seen($at))) {
                    return $at;
                }
            }

            $by *= 2;
        } while (!$onIt && !($reach->x0 <= $room->x0 && $reach->y0 <= $room->y0 && $reach->x1 >= $room->x1 && $reach->y1 >= $room->y1));

        return null;
    }

    /** @return Generator<int, Chip, mixed, void> */
    private function clearLines(int $index, float $w, float $h, Chip ...$placed): Generator
    {
        $feature = $this->features[$index];
        $nearLeft = $feature->x < $this->sheet->roomW / 2;
        $drawn = Vec\flat_map($placed, static fn (Chip $one): array => $one->route());
        $boxes = $this->boxes(...$placed);
        $room = new Box(0.0, 0.0, $this->sheet->roomW, $this->sheet->foot());
        $sides = Vec\map([$nearLeft, !$nearLeft], fn (bool $left): array => $this->spots($left, $w, $h, $feature, ...$placed));
        $dots = Vec\values($this->dots($feature, $boxes));
        $walls = [...$boxes, ...$this->middlesBut($index)];
        $filed = self::filed($walls);
        $drawnNear = self::filedLines($drawn);
        $clear = static function (Segment $line) use ($filed, $drawnNear): bool {
            $reach = ReferenceLines::boxOf($line, 0.0);
            foreach ($filed->near($reach) as $one) {
                if ($line->cuts($one)) {
                    return false;
                }
            }
            foreach ($drawnNear->near($reach) as $one) {
                if ($line->near($one, MarginLine::APART)) {
                    return false;
                }
            }

            return true;
        };

        $lines = new MarginLine($walls, $drawn, $room);

        foreach ($sides as $spots) {
            if ([] === $spots) {
                continue;
            }
            $starts = Vec\map($spots, static fn (array $spot): array => [$spot[2], $spot[1]]);
            $routes = [];
            foreach ($spots as [$x, $edge, $y]) {
                $from = new Point($edge, $y);
                foreach ($dots as $at => $dot) {
                    foreach ([false, true] as $bent) {
                        $leader = $bent ? ($routes[$at] ??= $lines->search($dot, $starts))->to(MarginLine::key($y)) : [$from, $dot];
                        if (null === $leader) {
                            continue;
                        }
                        $chip = new Chip($feature->kind, $feature->lines, $x, $y, $w, $h, 'margin', $leader, true);
                        if (Iter\all($chip->route(), $clear)) {
                            yield $chip;
                        }
                    }
                }
            }
        }
    }

    /** @return list<array{float, float, float}> where the name may sit in the margin on that side, nearest the feature first: its middle across, the edge its line leaves from, and its middle down; beside the wall, or, where that is taken, beyond the furthest table's name that runs past the wall; there only where the name stays on the paper, unless no spot on the paper is left */
    private function spots(bool $left, float $w, float $h, FeatureMark $feature, Chip ...$placed): array
    {
        $chips = Vec\map($placed, static fn (Chip $one): Box => $one->box()->grown(2.0));
        $drawn = Vec\flat_map($placed, static fn (Chip $one): array => $one->route());
        $wall = $left ? 0.0 : $this->sheet->roomW;
        $past = $wall;
        foreach ($this->labels as $label) {
            $past = $left ? Math\minva($past, $label->x0) : Math\maxva($past, $label->x1);
        }
        $xs = Vec\map(
            Math\abs($past - $wall) > 1e-6 ? [$wall, $past] : [$wall],
            static fn (float $from): float => $left ? $from - self::MARGIN_GAP - $w / 2 : $from + self::MARGIN_GAP + $w / 2,
        );
        $onPaper = Vec\filter($xs, fn (float $x): bool => $x === $xs[0] || $this->sheet->holds(Box::around($x, $h / 2, $w, $h)));
        $foot = $this->sheet->foot();
        $start = Math\minva(Math\maxva($feature->y, $h / 2), $this->sheet->roomH - $h / 2);
        $steps = (int) Math\ceil(2 * $foot / self::STEP) + 2;

        foreach ([$onPaper, $xs] as $tried) {
            $spots = [];
            for ($step = 0; $step < $steps; ++$step) {
                $y = $start + (0 === $step % 2 ? 1 : -1) * Math\ceil($step / 2) * self::STEP;
                foreach ($tried as $x) {
                    if ($this->marginFree(Box::around($x, $y, $w, $h), $foot, $chips, $drawn)) {
                        $spots[] = [$x, $left ? $x + $w / 2 : $x - $w / 2, $y];
                        break;
                    }
                }
            }
            if ([] !== $spots) {
                return $spots;
            }
        }

        return [];
    }

    /**
     * @param list<Box>     $chips
     * @param list<Segment> $drawn
     */
    private function marginFree(Box $box, float $foot, array $chips, array $drawn): bool
    {
        if ($box->y0 < 0.0 || $box->y1 > $foot) {
            return false;
        }
        foreach ($this->labels as $one) {
            if ($box->crosses($one)) {
                return false;
            }
        }
        $near = $box->grown(1.0);
        foreach ($chips as $one) {
            if ($near->crosses($one)) {
                return false;
            }
        }
        $round = $box->grown(2.0);
        foreach ($drawn as $one) {
            if ($one->cuts($round)) {
                return false;
            }
        }

        return true;
    }

    /** Its line to the first dot in the order whose line reaches it, breaking 3 pt short of and beyond every name it passes and running at least 3 pt from its last break; failing every dot, its line to the first. */
    private function pastFewestNames(int $index, float $w, float $h, Chip ...$placed): Chip
    {
        $feature = $this->features[$index];
        $nearLeft = $feature->x < $this->sheet->roomW / 2;
        $sides = Vec\map([$nearLeft, !$nearLeft], fn (bool $left): array => $this->spots($left, $w, $h, $feature, ...$placed));
        $chips = Vec\map($placed, static fn (Chip $one): Box => $one->box()->grown(2.0));
        $drawn = Vec\flat_map($placed, static fn (Chip $one): array => $one->route());
        $room = new Box(0.0, 0.0, $this->sheet->roomW, $this->sheet->foot());
        $spots = [...$sides[0], ...$sides[1]];
        $walls = [...$chips, ...$this->middlesBut($index)];
        $full = [] === $spots;
        if ($full) {
            $x = $nearLeft ? -self::MARGIN_GAP - $w / 2 : $this->sheet->roomW + self::MARGIN_GAP + $w / 2;
            $spots = [[$x, $nearLeft ? $x + $w / 2 : $x - $w / 2, Math\minva(Math\maxva($feature->y, $h / 2), $this->sheet->roomH - $h / 2)]];
        }
        $near = $full ? 1 : Iter\count($sides[0]);
        $starts = Vec\map($spots, static fn (array $spot): array => [$spot[2], $spot[1]]);
        $clearOfMargins = new MarginLine($walls, $drawn, $room);
        $pastMargins = new MarginLine([], $drawn, $room);
        $known = [];
        $line = function (Point $dot) use (&$known, $clearOfMargins, $pastMargins, $starts, $spots, $walls, $chips, $near, $feature, $w, $h, $full): Chip {
            $key = $dot->x . ',' . $dot->y;
            if (Iter\contains_key($known, $key)) {
                return $known[$key];
            }
            $passable = $this->labels;
            $breaks = $this->labels;
            $found = $clearOfMargins->past($dot, $passable, $starts);
            if ([] === $found) {
                $passable = [...$this->labels, ...$walls];
                $breaks = [...$this->labels, ...$chips];
                $found = $pastMargins->past($dot, $passable, $starts);
            }
            $at = 0;
            $leader = [new Point($spots[0][1], $spots[0][2]), new Point($dot->x, $spots[0][2]), $dot];
            $bestScore = null;
            foreach ($found as $start => [$route, $passed, $crossed]) {
                $runs = Segment::path($route);
                $score = [$passed, $crossed, (int) ($start >= $near), Iter\count($runs), self::length($runs)];
                if (null === $bestScore || $score < $bestScore) {
                    $bestScore = $score;
                    [$at, $leader] = [$start, $route];
                }
            }
            [$x, , $y] = $spots[$at];
            $route = Segment::path($leader);
            $gaps = Vec\filter($breaks, static fn (Box $name): bool => Iter\any($route, static fn (Segment $one): bool => $one->cuts($name)));

            return $known[$key] = new Chip($feature->kind, $feature->lines, $x, $y, $w, $h, 'margin', $leader, false, $full, $gaps);
        };
        $names = $this->boxes(...$placed);
        $dot = $this->dots($feature, $names, static fn (Point $dot): bool => self::reaches($line($dot), $dot))->current()
            ?? $this->dots($feature, $names)->current()
            ?? new Point($feature->x, $feature->y);

        return $line($dot);
    }

    /** Whether the drawn line ends on the dot, its last run at least 3 pt long when a break comes before it. */
    private static function reaches(Chip $chip, Point $dot): bool
    {
        $runs = $chip->runs();
        $last = Iter\last($runs);

        return null !== $last
            && (Iter\last($last)?->is($dot) ?? false)
            && (1 === Iter\count($runs) || self::length(Segment::path($last)) >= self::RESUME - 1e-6);
    }

    /** @param list<Segment> $lines */
    private static function length(array $lines): float
    {
        return Math\sum_floats(Vec\map($lines, static fn (Segment $one): float => Math\abs($one->to->x - $one->from->x) + Math\abs($one->to->y - $one->from->y)));
    }
}
