<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Chip;
use App\Domain\Seating\Print\Model\FeatureMark;
use App\Domain\Seating\Print\Model\Frame;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Ref;
use App\Domain\Seating\Print\Model\Segment;
use App\Domain\Seating\Print\Model\Solid;
use App\Enum\RoomFeatureKind;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** sc-145401, as the design demo's printPartNames.ts places them: each feature a part page draws inside its part, named by sc-111738's rules for a keyed sheet read on the part page — on, along or beside its piece clear of every table, chair, row and seat, else off the plan with sc-110753's line and dot; never over a reference or its line, another name, a match line's name, the key plan, the key or the scale bar, and never in a strip past a match line. */
final readonly class PartPageNames
{
    private const float CROSS_CM = 0.5;

    private const float OFF_STEP = 4.0;

    private const int OFF_MOST = 600;

    private const array RINGS = [3.0, 22.0, 44.0];

    /** @var list<Box> */
    private array $strips;

    /** @var list<Box> */
    private array $fixed;

    /** @var list<Box> */
    private array $refBoxes;

    /** @var list<Box> */
    private array $refNames;

    /** @var list<Segment> */
    private array $refLines;

    /** @var array<int, Point> */
    private array $middles;

    /** @var list<Box> */
    private array $exits;

    /**
     * @param array<int, FeatureMark> $pieces     on the paper, each by its place in the room's features
     * @param list<Solid>             $furniture  on the paper: the page's own items and its grey ones
     * @param list<Box>               $spaces     on the paper: those items' wheelchair spaces
     * @param list<Ref>               $refs       the page's references, already placed
     * @param list<Box>               $matchNames each match line's name as drawn
     * @param Box                     $sheet      where a name may sit at all: the printable left, under the head, short of the key, above the legend
     */
    public function __construct(
        private array $pieces,
        private Frame $fit,
        private Box $part,
        private Box $frame,
        private array $furniture,
        private array $spaces,
        array $refs,
        Box $keyPlan,
        Box $scale,
        array $matchNames,
        private Box $sheet,
        private int $roomW,
        private int $roomL,
    ) {
        $this->strips = Vec\map(Vec\filter([
            new Box($frame->x0, $frame->y0, $frame->x1, $part->y0),
            new Box($frame->x0, $part->y1, $frame->x1, $frame->y1),
            new Box($frame->x0, $frame->y0, $part->x0, $frame->y1),
            new Box($part->x1, $frame->y0, $frame->x1, $frame->y1),
        ], static fn (Box $one): bool => $one->x1 - $one->x0 > 0.5 && $one->y1 - $one->y0 > 0.5), static fn (Box $one): Box => $one->grown(1.0));
        $this->fixed = [$keyPlan->grown(2.0), $scale->grown(1.0), ...Vec\map($matchNames, static fn (Box $one): Box => $one->grown(1.0))];
        $this->refNames = Vec\map($refs, static fn (Ref $ref): Box => $ref->box);
        $this->refBoxes = Vec\map($refs, static fn (Ref $ref): Box => $ref->box->grown(2.0));
        $this->refLines = Vec\flat_map($refs, static fn (Ref $ref): array => Segment::path($ref->leader ?? []));
        $this->middles = Dict\map($pieces, static fn (FeatureMark $one): Point => new Point($one->x, $one->y));
        $this->exits = Vec\map(Vec\filter($pieces, static fn (FeatureMark $one): bool => RoomFeatureKind::Exit === $one->kind), static fn (FeatureMark $one): Box => $one->box);
    }

    /**
     * @param list<FeatureMark> $features in centimetres
     *
     * @return array<int, FeatureMark> in centimetres, the part of each feature inside the part, by its place in the room's features: a feature wholly inside stays whole, one across the part's edge is cut at it
     */
    public static function piecesIn(array $features, Box $cell): array
    {
        $pieces = [];
        foreach ($features as $at => $feature) {
            $inside = self::overlap($feature->box, $cell);
            if (null === $inside) {
                continue;
            }
            $whole = $feature->box->x0 >= $cell->x0 && $feature->box->x1 <= $cell->x1 && $feature->box->y0 >= $cell->y0 && $feature->box->y1 <= $cell->y1;
            $pieces[$at] = $whole ? $feature : $feature->cut($inside);
        }

        return $pieces;
    }

    /**
     * @param list<FeatureMark> $features in centimetres
     *
     * @return list<int> the features a part page shows only in the strips past its match lines, which it draws grey and leaves unnamed
     */
    public static function greyIn(array $features, Box $cell, Frame $fit, Box $frame): array
    {
        return Vec\keys(Dict\filter($features, static fn (FeatureMark $one): bool => null === self::overlap($one->box, $cell) && $one->onPaper($fit)->box->crosses($frame)));
    }

    /** @return list<Chip> one per piece, in the features' order */
    public function place(): array
    {
        $placed = [];
        foreach ($this->pieces as $id => $piece) {
            $lines = $piece->lines;
            $text = 0.0;
            foreach ($lines as $line) {
                $text = Math\maxva($text, InstrumentSans::width($line, 12.0));
            }
            $exit = RoomFeatureKind::Exit === $piece->kind;
            $w = $text + 2 * FeatureChips::PAD + ($exit ? FeatureChips::EXIT_MARK + 4 : 0.0);
            $h = Iter\count($lines) * FeatureChips::LINE + 3;
            $placed[] = $this->nearby($id, $piece, $w, $h, $placed) ?? $this->offPlan($id, $piece, $w, $h, $placed);
        }

        return $placed;
    }

    private static function overlap(Box $a, Box $b): ?Box
    {
        $box = new Box(Math\maxva($a->x0, $b->x0), Math\maxva($a->y0, $b->y0), Math\minva($a->x1, $b->x1), Math\minva($a->y1, $b->y1));

        return $box->x1 - $box->x0 > self::CROSS_CM && $box->y1 - $box->y0 > self::CROSS_CM ? $box : null;
    }

    /** @param list<Chip> $placed */
    private function nearby(int $id, FeatureMark $piece, float $w, float $h, array $placed): ?Chip
    {
        $exit = RoomFeatureKind::Exit === $piece->kind;
        $on = $exit ? [] : $this->onFeature($piece, $w, $h);
        $first = $exit ? $this->inward($piece) : null;
        $names = [...$this->refNames, ...Vec\map($placed, static fn (Chip $one): Box => $one->box()->grown(2.0))];
        $tiers = [[$on, 'on'], ...Vec\map(self::RINGS, fn (float $gap): array => [$this->beside($piece, $w, $h, $gap, $first), 'beside'])];

        foreach ($tiers as [$spots, $where]) {
            foreach ($spots as $at) {
                $box = Box::around($at->x, $at->y, $w, $h);
                if ($this->hard($box, $id, $placed) && $this->soft($box, $piece->box) && ('on' === $where || self::besideClear($box, $piece->box, $names))) {
                    return new Chip($piece->kind, $piece->lines, $at->x, $at->y, $w, $h, $where, null, true);
                }
            }
        }

        return null;
    }

    /** @param list<Chip> $placed */
    private function hard(Box $box, int $id, array $placed): bool
    {
        if ($box->x0 < $this->sheet->x0 || $box->y0 < $this->sheet->y0 || $box->x1 > $this->sheet->x1 || $box->y1 > $this->sheet->y1) {
            return false;
        }
        foreach ([...$this->strips, ...$this->fixed, ...$this->refBoxes, ...$this->spaces] as $one) {
            if ($box->crosses($one)) {
                return false;
            }
        }
        $wider = $box->grown(1.0);
        foreach ($this->refLines as $line) {
            if ($line->cuts($wider)) {
                return false;
            }
        }
        foreach ($this->middles as $other => $middle) {
            if ($other !== $id && $box->crosses(Box::around($middle->x, $middle->y, 6.0, 6.0))) {
                return false;
            }
        }
        $widest = $box->grown(2.0);
        foreach ($placed as $one) {
            if ($box->crosses($one->box()->grown(2.0)) || Iter\any($one->route(), static fn (Segment $line): bool => $line->cuts($widest))) {
                return false;
            }
        }

        return true;
    }

    private function soft(Box $box, Box $own): bool
    {
        return Iter\all($this->furniture, static fn (Solid $one): bool => !$one->hits($box))
            && Iter\all($this->exits, static fn (Box $one): bool => $one === $own || !$box->crosses($one));
    }

    /** @param list<Box> $names */
    private static function besideClear(Box $box, Box $own, array $names): bool
    {
        if ($box->gapTo($own) > self::RINGS[2] + 0.01) {
            return false;
        }

        return Iter\any($own->uncovered(...$names), static function (Box $part) use ($box, $names): bool {
            $strip = $box->stripTo($part);

            return !Iter\any($names, $strip->crosses(...));
        });
    }

    /** @return list<Point> */
    private function onFeature(FeatureMark $piece, float $w, float $h): array
    {
        $along = $piece->along();
        $spots = [];
        for ($d = 0.0; $d <= $piece->halfLength(); $d += 4) {
            foreach (0.0 === $d ? [1] : [1, -1] as $sign) {
                $at = new Point($piece->x + $sign * $d * $along->x, $piece->y + $sign * $d * $along->y);
                if ($piece->holds(Box::around($at->x, $at->y, $w, $h))) {
                    $spots[] = $at;
                }
            }
        }

        return $spots;
    }

    private function inward(FeatureMark $piece): string
    {
        $x = ($piece->x - $this->fit->ox) / $this->fit->s;
        $y = ($piece->y - $this->fit->oy) / $this->fit->s;
        $walls = ['right' => $x, 'left' => $this->roomW - $x, 'below' => $y, 'above' => $this->roomL - $y];
        $least = 'right';
        foreach ($walls as $side => $distance) {
            if ($distance < $walls[$least]) {
                $least = $side;
            }
        }

        return $least;
    }

    /** @return list<Point> beside the piece inside its part, an Exit's room side first, then inside before just outside the part's edge, then furthest from the furniture */
    private function beside(FeatureMark $piece, float $w, float $h, float $gap, ?string $first): array
    {
        $box = $piece->box;
        $centre = $box->centre();
        $walls = $this->part;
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
            foreach ([
                [$box->x0 - $walls->x0 < $near, new Point($walls->x0 - 4 - $w / 2, $centre->y)],
                [$walls->x1 - $box->x1 < $near, new Point($walls->x1 + 4 + $w / 2, $centre->y)],
                [$box->y0 - $walls->y0 < $near, new Point($centre->x, $walls->y0 - 4 - $h / 2)],
                [$walls->y1 - $box->y1 < $near, new Point($centre->x, $walls->y1 + 4 + $h / 2)],
            ] as [$against, $at]) {
                if ($against) {
                    $spots[] = ['wall', $at, true];
                }
            }
        }
        $own = $box->grown(1.0);
        $spots = Vec\filter($spots, static fn (array $spot): bool => !Box::around($spot[1]->x, $spot[1]->y, $w, $h)->crosses($own));
        $clearance = function (Point $at) use ($w, $h): float {
            $least = \INF;
            foreach ($this->furniture as $one) {
                $least = Math\minva($least, $one->gapTo(Box::around($at->x, $at->y, $w, $h)));
            }

            return $least;
        };
        $spots = Vec\sort($spots, static fn (array $a, array $b): int => (((int) ($b[0] === $first)) <=> ((int) ($a[0] === $first)))
            ?: (((int) $a[2]) <=> ((int) $b[2]))
            ?: ($clearance($b[1]) <=> $clearance($a[1])));

        return Vec\map($spots, static fn (array $spot): Point => $spot[1]);
    }

    /** @param list<Chip> $placed off the plan: outside the plan's frame, nearest first, with a straight or once-bent line to a dot on the piece clear of every table, chair, reference, name and line */
    private function offPlan(int $id, FeatureMark $piece, float $w, float $h, array $placed): Chip
    {
        $own = $piece->box;
        $ownPart = $this->part->grown(-0.5);
        $along = $piece->along();
        $half = $piece->halfLength();
        $dots = Vec\filter(
            Vec\map([0.0, 0.3, -0.3, 0.6, -0.6], static fn (float $t): Point => new Point($piece->x + $t * $half * $along->x, $piece->y + $t * $half * $along->y)),
            $ownPart->contains(...),
        );
        $ends = [] === $dots ? [$own->centre()] : $dots;
        $middle = $own->centre();
        $outside = $this->frame->grown(3.0);
        $spots = [];
        $distances = [];
        for ($y = $this->sheet->y0 + $h / 2; $y + $h / 2 <= $this->sheet->y1; $y += self::OFF_STEP) {
            for ($x = $this->sheet->x0 + $w / 2; $x + $w / 2 <= $this->sheet->x1; $x += self::OFF_STEP) {
                if (!Box::around($x, $y, $w, $h)->crosses($outside)) {
                    $spots[] = new Point($x, $y);
                    $distances[] = ($x - $middle->x) ** 2 + ($y - $middle->y) ** 2;
                }
            }
        }

        $others = [
            ...Vec\map($placed, static fn (Chip $one): Box => $one->box()->grown(2.0)),
            ...$this->refBoxes,
            ...$this->fixed,
            ...Vec\map(Vec\values(Dict\filter_keys($this->middles, static fn (int $other): bool => $other !== $id)), static fn (Point $at): Box => Box::around($at->x, $at->y, 2 * MarginLine::APART, 2 * MarginLine::APART)),
            ...Vec\map(Vec\filter($this->furniture, static fn (Solid $one): bool => !$one->hits($own)), static fn (Solid $one): Box => $one->box),
        ];
        $drawn = [...$this->refLines, ...Vec\flat_map($placed, static fn (Chip $one): array => $one->route())];
        $clear = /** @param list<Point> $path */ static function (array $path, Box $box) use ($others, $drawn): bool {
            foreach (Segment::path($path) as $line) {
                if ($line->cuts($box->grown(-0.5))) {
                    return false;
                }
                $span = ReferenceLines::boxOf($line, 1.0);
                foreach ($others as $one) {
                    if ($span->crosses($one) && $line->cuts($one)) {
                        return false;
                    }
                }
                foreach ($drawn as $one) {
                    if ($line->near($one, MarginLine::APART)) {
                        return false;
                    }
                }
            }

            return true;
        };

        $tried = 0;
        $nearest = null;
        foreach (Vec\keys(Dict\sort($distances)) as $index) {
            $at = $spots[$index];
            $box = Box::around($at->x, $at->y, $w, $h);
            if (!$this->hard($box, $id, $placed)) {
                continue;
            }
            $nearest ??= $at;
            foreach ($ends as $dot) {
                $start = self::sideTowards($box, $dot);
                foreach ([[$start, $dot], [$start, new Point($dot->x, $start->y), $dot], [$start, new Point($start->x, $dot->y), $dot]] as $leader) {
                    if ($clear($leader, $box)) {
                        return new Chip($piece->kind, $piece->lines, $at->x, $at->y, $w, $h, 'margin', $leader, true);
                    }
                }
            }
            if (++$tried >= self::OFF_MOST) {
                break;
            }
        }

        $at = $nearest ?? $middle;
        $box = Box::around($at->x, $at->y, $w, $h);

        return new Chip($piece->kind, $piece->lines, $at->x, $at->y, $w, $h, 'margin', [self::sideTowards($box, $ends[0]), $ends[0]], false);
    }

    private static function sideTowards(Box $box, Point $dot): Point
    {
        $centre = $box->centre();

        return match (true) {
            $dot->x < $box->x0 => new Point($box->x0, $centre->y),
            $dot->x > $box->x1 => new Point($box->x1, $centre->y),
            $dot->y < $box->y0 => new Point($centre->x, $box->y0),
            default => new Point($centre->x, $box->y1),
        };
    }
}
