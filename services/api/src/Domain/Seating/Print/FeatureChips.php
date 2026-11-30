<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Chip;
use App\Domain\Seating\Print\Model\FeatureMark;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Segment;
use App\Domain\Seating\Print\Model\Sheet;
use App\Domain\Seating\Print\Model\Solid;
use App\Enum\RoomFeatureKind;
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

    private const float MARGIN_GAP = 8.0;

    private const float STEP = 6.0;

    private const array RINGS = [3.0, 22.0, 44.0];

    private const array WIDTHS = ['i' => 0.3, 'l' => 0.3, 'j' => 0.3, 't' => 0.3, 'f' => 0.3, 'r' => 0.3, '.' => 0.3, ',' => 0.3, ':' => 0.3, ';' => 0.3, '’' => 0.3, "'" => 0.3, '/' => 0.3, '(' => 0.3, ')' => 0.3, '|' => 0.3, '!' => 0.3, '·' => 0.3, ' ' => 0.3, 'm' => 0.82, 'w' => 0.82, 'M' => 0.82, 'W' => 0.82, '@' => 0.82, '%' => 0.82];

    /** @var list<Box> */
    private array $labels;

    /** @var list<Box> */
    private array $exits;

    /** @var list<Point> */
    private array $middles;

    /**
     * @param list<FeatureMark> $features
     * @param list<Box>         $labels    every table's, row's and seat's name and count
     * @param list<Solid>       $furniture
     */
    public function __construct(
        private array $features,
        array $labels,
        private array $furniture,
        private Sheet $sheet,
    ) {
        $this->labels = Vec\map($labels, static fn (Box $box): Box => $box->grown(2.0));
        $this->exits = Vec\map(Vec\filter($features, static fn (FeatureMark $one): bool => RoomFeatureKind::Exit === $one->kind), static fn (FeatureMark $one): Box => $one->box);
        $this->middles = Vec\map($features, static fn (FeatureMark $one): Point => new Point($one->x, $one->y));
    }

    public static function textWidth(string $text, float $size = 12.0): float
    {
        $em = 0.0;
        foreach (Str\chunk($text) as $one) {
            $em += match (true) {
                Iter\contains_key(self::WIDTHS, $one) => self::WIDTHS[$one],
                \ctype_digit($one) => 0.56,
                Str\lowercase($one) !== $one => 0.64,
                default => 0.52,
            };
        }

        return $em * $size;
    }

    /** @return list<string> wrapped at its spaces from 132 pt; a word wider than that keeps a line of its own */
    public static function wrap(string $words): array
    {
        $lines = [];
        foreach (Str\split($words, ' ') as $word) {
            $last = Iter\last($lines);
            if (null !== $last && self::textWidth($last . ' ' . $word) <= self::MOST) {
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
            $over = Math\maxva($over, Sheet::PRINTABLE - ($sheet->left + $one->box()->x0), $sheet->left + $one->box()->x1 - ($sheet->paperW - Sheet::PRINTABLE));
        }

        return $over;
    }

    /** @return list<Chip> one per feature, in the features' order */
    public function place(): array
    {
        $placed = [];

        foreach ($this->features as $index => $feature) {
            $w = $this->width($feature);
            $h = Iter\count($feature->lines) * self::LINE + 3;
            $on = RoomFeatureKind::Exit === $feature->kind ? [] : $this->onFeature($feature, $w, $h);
            $rings = Vec\map(self::RINGS, fn (float $gap): array => $this->beside($feature, $w, $h, $gap));
            $tiers = [[$on, true, 'on'], ...Vec\map($rings, static fn (array $spots): array => [$spots, true, 'beside']), [$on, false, 'on'], ...Vec\map($rings, static fn (array $spots): array => [$spots, false, 'beside'])];

            $chip = null;
            foreach ($tiers as [$spots, $strict, $where]) {
                foreach ($spots as $at) {
                    $box = Box::around($at->x, $at->y, $w, $h);
                    if ($this->clear($box, $placed, $index) && (!$strict || $this->offFurniture($box))) {
                        $chip = new Chip($feature->kind, $feature->lines, $at->x, $at->y, $w, $h, $where, null, true);

                        break 2;
                    }
                }
            }
            $placed[] = $chip ?? $this->inMargin($feature, $w, $h, $placed);
        }

        return $placed;
    }

    private function width(FeatureMark $feature): float
    {
        $text = 0.0;
        foreach ($feature->lines as $line) {
            $text = Math\maxva($text, self::textWidth($line));
        }

        return $text + 2 * self::PAD + (RoomFeatureKind::Exit === $feature->kind ? self::EXIT_MARK + 4 : 0.0);
    }

    /** @param list<Chip> $placed */
    private function clear(Box $box, array $placed, int $own): bool
    {
        if (Iter\any($this->labels, $box->crosses(...))) {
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

    private function offFurniture(Box $box): bool
    {
        return Iter\all($this->furniture, static fn (Solid $one): bool => !$one->hits($box))
            && Iter\all($this->exits, static fn (Box $one): bool => !$box->crosses($one));
    }

    private function clearance(Point $at, float $w, float $h): float
    {
        $least = \INF;
        foreach ($this->furniture as $one) {
            $least = Math\minva($least, $one->gapTo(Box::around($at->x, $at->y, $w, $h)));
        }

        return $least;
    }

    /** @return list<Point> */
    private function onFeature(FeatureMark $feature, float $w, float $h): array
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
    private function inward(FeatureMark $feature): string
    {
        $walls = ['right' => $feature->x, 'left' => $this->sheet->roomW - $feature->x, 'below' => $feature->y, 'above' => $this->sheet->roomH - $feature->y];
        $least = 'right';
        foreach ($walls as $side => $distance) {
            if ($distance < $walls[$least]) {
                $least = $side;
            }
        }

        return $least;
    }

    /** @return list<Point> an Exit's room side first, then inside before just outside a wall, then furthest from the furniture */
    private function beside(FeatureMark $feature, float $w, float $h, float $gap): array
    {
        $box = $feature->box;
        $centre = $box->centre();
        $roomW = $this->sheet->roomW;
        $roomH = $this->sheet->roomH;
        $inside = static fn (float $x, float $y): Point => new Point(Math\minva(Math\maxva($x, 3 + $w / 2), $roomW - 3 - $w / 2), Math\minva(Math\maxva($y, 3 + $h / 2), $roomH - 3 - $h / 2));
        $spots = [
            ['right', $inside($box->x1 + $gap + $w / 2, $centre->y), false],
            ['left', $inside($box->x0 - $gap - $w / 2, $centre->y), false],
            ['below', $inside($centre->x, $box->y1 + $gap + $h / 2), false],
            ['above', $inside($centre->x, $box->y0 - $gap - $h / 2), false],
        ];

        if (self::RINGS[0] === $gap) {
            $near = 1.5;
            $outside = [
                [$box->x0 < $near, new Point(-4 - $w / 2, $centre->y)],
                [$roomW - $box->x1 < $near, new Point($roomW + 4 + $w / 2, $centre->y)],
                [$box->y0 < $near, new Point($centre->x, -4 - $h / 2)],
                [$roomH - $box->y1 < $near, new Point($centre->x, $roomH + 4 + $h / 2)],
            ];
            foreach ($outside as [$against, $at]) {
                if ($against) {
                    $spots[] = ['wall', $at, true];
                }
            }
        }

        $own = $box->grown(1.0);
        $spots = Vec\filter($spots, fn (array $spot): bool => !Box::around($spot[1]->x, $spot[1]->y, $w, $h)->crosses($own)
            && (!$spot[2] || $this->sheet->holds(Box::around($spot[1]->x, $spot[1]->y, $w, $h))));
        $first = RoomFeatureKind::Exit === $feature->kind ? $this->inward($feature) : null;
        $spots = Vec\sort($spots, fn (array $a, array $b): int => (((int) ($b[0] === $first)) <=> ((int) ($a[0] === $first)))
            ?: (((int) $a[2]) <=> ((int) $b[2]))
            ?: ($this->clearance($b[1], $w, $h) <=> $this->clearance($a[1], $w, $h)));

        return Vec\map($spots, static fn (array $spot): Point => $spot[1]);
    }

    /**
     * @param list<Box> $names
     *
     * @return list<Point> where a margin name's line may end, no name over it, in the order to try: the feature's middle, along its long side, the clear point on it nearest its middle, and only when the whole feature is covered, the clear point beside it nearest its middle
     */
    private function dots(FeatureMark $feature, array $names): array
    {
        $along = $feature->along();
        $half = $feature->halfLength();
        $dots = Vec\filter(
            Vec\map([0.0, 0.3, -0.3, 0.6, -0.6], static fn (float $t): Point => new Point($feature->x + $t * $half * $along->x, $feature->y + $t * $half * $along->y)),
            static fn (Point $dot): bool => !Iter\any($names, static fn (Box $one): bool => $one->contains($dot)),
        );
        $on = $this->nearestClear($feature, $names, true);
        $beside = null === $on ? $this->nearestClear($feature, $names, false) : null;

        return [...$dots, ...Vec\filter_nulls([$on, $beside])];
    }

    /** @param list<Box> $names @return ?Point no name over it, nearest the feature's middle, on the feature or beside it, just off the edges of the names near it */
    private function nearestClear(FeatureMark $feature, array $names, bool $onIt): ?Point
    {
        $middle = new Point($feature->x, $feature->y);
        $reach = $feature->box->grown(self::RINGS[2]);
        $near = Vec\filter($names, $reach->crosses(...));
        $xs = [$middle->x, $feature->box->x0 + 0.5, $feature->box->x1 - 0.5, ...Vec\flat_map($near, static fn (Box $one): array => [$one->x0 - 0.5, $one->x1 + 0.5])];
        $ys = [$middle->y, $feature->box->y0 + 0.5, $feature->box->y1 - 0.5, ...Vec\flat_map($near, static fn (Box $one): array => [$one->y0 - 0.5, $one->y1 + 0.5])];
        $room = new Box(0.0, 0.0, $this->sheet->roomW, $this->sheet->roomH);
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
            if (!Iter\any($near, static fn (Box $one): bool => $one->contains($at))) {
                return $at;
            }
        }

        return null;
    }

    /** @param list<Chip> $placed */
    private function inMargin(FeatureMark $feature, float $w, float $h, array $placed): Chip
    {
        $nearLeft = $feature->x < $this->sheet->roomW / 2;
        $chips = Vec\map($placed, static fn (Chip $one): Box => $one->box()->grown(2.0));
        $drawn = Vec\flat_map($placed, static fn (Chip $one): array => $one->route());
        $boxes = [...$this->labels, ...$chips];
        $room = new Box(0.0, 0.0, $this->sheet->roomW, $this->sheet->foot());
        $sides = Vec\map([$nearLeft, !$nearLeft], fn (bool $left): array => $this->side($left, $feature, $w, $h, ...$placed));
        $dots = $this->dots($feature, $boxes);
        $clear = static fn (Segment $line): bool => Iter\all($boxes, static fn (Box $one): bool => !$line->cuts($one))
            && Iter\all($drawn, static fn (Segment $one): bool => !$line->meets($one));

        foreach ($sides as [$x, $edge, $ys]) {
            if ([] === $ys) {
                continue;
            }
            $lines = new MarginLine($boxes, $drawn, $edge, $ys, $room);
            $routes = Vec\map($dots, $lines->from(...));
            foreach ($ys as $y) {
                $from = new Point($edge, $y);
                foreach ($dots as $index => $dot) {
                    foreach ([[$from, $dot], $routes[$index][MarginLine::key($y)] ?? null] as $leader) {
                        if (null === $leader) {
                            continue;
                        }
                        $chip = new Chip($feature->kind, $feature->lines, $x, $y, $w, $h, 'margin', $leader, true);
                        if (Iter\all($chip->route(), $clear)) {
                            return $chip;
                        }
                    }
                }
            }
        }

        $full = Iter\all($sides, static fn (array $side): bool => [] === $side[2]);
        $past = $this->pastFewestNames($feature, $w, $h, $dots[0] ?? new Point($feature->x, $feature->y), ...$placed);
        if (null !== $past) {
            [$x, $y, $leader, $gaps] = $past;

            return new Chip($feature->kind, $feature->lines, $x, $y, $w, $h, 'margin', $leader, false, $full, $gaps);
        }

        [$x, $edge, $ys] = $sides[0];
        $y = $ys[0] ?? Math\minva(Math\maxva($feature->y, $h / 2), $this->sheet->roomH - $h / 2);

        return new Chip($feature->kind, $feature->lines, $x, $y, $w, $h, 'margin', [new Point($edge, $y), new Point($feature->x, $feature->y)], false, $full);
    }

    /** @return array{float, float, list<float>} the name's middle across, the margin's edge the line leaves from, and where the name may sit, nearest the feature first */
    private function side(bool $left, FeatureMark $feature, float $w, float $h, Chip ...$placed): array
    {
        $chips = Vec\map($placed, static fn (Chip $one): Box => $one->box()->grown(2.0));
        $drawn = Vec\flat_map($placed, static fn (Chip $one): array => $one->route());
        $x = $left ? -self::MARGIN_GAP - $w / 2 : $this->sheet->roomW + self::MARGIN_GAP + $w / 2;
        $foot = $this->sheet->foot();
        $start = Math\minva(Math\maxva($feature->y, $h / 2), $this->sheet->roomH - $h / 2);
        $steps = (int) Math\ceil(2 * $foot / self::STEP) + 2;
        $ys = [];

        for ($step = 0; $step < $steps; ++$step) {
            $y = $start + (0 === $step % 2 ? 1 : -1) * Math\ceil($step / 2) * self::STEP;
            $box = Box::around($x, $y, $w, $h);
            if ($box->y0 >= 0.0 && $box->y1 <= $foot
                && Iter\all($chips, static fn (Box $one): bool => !$box->crosses($one->grown(1.0)))
                && Iter\all($drawn, static fn (Segment $one): bool => !$one->cuts($box->grown(2.0)))) {
                $ys[] = $y;
            }
        }

        return [$x, $left ? $x + $w / 2 : $x - $w / 2, $ys];
    }

    /** @return ?array{float, float, list<Point>, list<Box>} for a feature closed in by names, the line past the fewest of them, the nearest margin when tied, then the fewest bends, then the shortest, and where it breaks, 3 pt short of and beyond each name's words */
    private function pastFewestNames(FeatureMark $feature, float $w, float $h, Point $dot, Chip ...$placed): ?array
    {
        $nearLeft = $feature->x < $this->sheet->roomW / 2;
        $sides = [$this->side($nearLeft, $feature, $w, $h, ...$placed), $this->side(!$nearLeft, $feature, $w, $h, ...$placed)];
        $chips = Vec\map($placed, static fn (Chip $one): Box => $one->box()->grown(2.0));
        $drawn = Vec\flat_map($placed, static fn (Chip $one): array => $one->route());
        $best = null;
        $bestScore = null;

        foreach ($sides as $rank => [$x, $edge, $ys]) {
            $legs = $this->legs($edge, $dot, $this->labels);
            foreach ($ys as $y) {
                $from = new Point($edge, $y);
                $leaders = [[$from, new Point($dot->x, $y), $dot], ...Vec\map($legs, static fn (float $leg): array => [$from, new Point($leg, $y), new Point($leg, $dot->y), $dot])];
                if (Math\abs($y - $dot->y) < 1e-6) {
                    $leaders = [[$from, $dot], ...$leaders];
                }
                foreach ($leaders as $leader) {
                    $route = Segment::path($leader);
                    if (!Iter\all($route, static fn (Segment $line): bool => Iter\all($chips, static fn (Box $one): bool => !$line->cuts($one))
                        && Iter\all($drawn, static fn (Segment $one): bool => !$line->meets($one)))) {
                        continue;
                    }
                    $passed = Vec\filter($this->labels, static fn (Box $name): bool => Iter\any($route, static fn (Segment $line): bool => $line->cuts($name)));
                    $gaps = Vec\map($passed, static fn (Box $name): Box => $name->grown(1.0));
                    $drawnPieces = Vec\flat_map($route, static fn (Segment $line): array => $line->outside($gaps));
                    $first = Iter\first($drawnPieces);
                    $last = Iter\last($drawnPieces);
                    if (null === $first || null === $last || !$first->from->is($from) || !$last->to->is($dot)) {
                        continue;
                    }
                    $length = Math\sum_floats(Vec\map($route, static fn (Segment $line): float => Math\abs($line->to->x - $line->from->x) + Math\abs($line->to->y - $line->from->y)));
                    $score = [Iter\count($passed), $rank, Iter\count($route), $length];
                    if (null === $bestScore || $score < $bestScore) {
                        $bestScore = $score;
                        $best = [$x, $y, $leader, $gaps];
                    }
                }
            }
        }

        return $best;
    }

    /** @param list<Box> $boxes @return list<float> where the line may turn: off the margin, then off the edges of the names near it, nearest the dot first */
    private function legs(float $edge, Point $dot, array $boxes): array
    {
        $low = Math\minva($edge, $dot->x);
        $high = Math\maxva($edge, $dot->x);
        $near = Vec\filter($boxes, static fn (Box $one): bool => $one->x1 >= $low && $one->x0 <= $high
            && $one->y1 >= $dot->y - 2 * self::RINGS[2] && $one->y0 <= $dot->y + 2 * self::RINGS[2]);
        $edges = Vec\filter(
            Vec\flat_map($near, static fn (Box $one): array => [$one->x0 - 0.5, $one->x1 + 0.5]),
            static fn (float $leg): bool => $leg > $low && $leg < $high,
        );
        $edges = Vec\sort($edges, static fn (float $a, float $b): int => Math\abs($a - $dot->x) <=> Math\abs($b - $dot->x));

        return [$edge + ($edge < $dot->x ? 4 : -4), ...$edges];
    }
}
