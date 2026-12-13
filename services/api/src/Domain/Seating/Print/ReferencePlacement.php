<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\FloorGeometry;
use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Chip;
use App\Domain\Seating\Print\Model\FeatureMark;
use App\Domain\Seating\Print\Model\Frame;
use App\Domain\Seating\Print\Model\Part;
use App\Domain\Seating\Print\Model\PlanItem;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Ref;
use App\Domain\Seating\Print\Model\Segment;
use App\Domain\Seating\Print\Model\Sheet;
use App\Domain\Seating\Print\Model\Solid;
use App\Pdf\Deadline;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

final readonly class ReferencePlacement
{
    private const array REF_SIZES = [10.0, 9.0, 8.0, 7.0];

    private const float CAP = 0.72;

    private const float BEARINGS = 0.06;

    private const float STROKE = 0.5;

    private const float CLEAR = 0.3;

    private const int RETRIES = 8;

    /**
     * @param list<PlanItem>        $items
     * @param array<string, string> $refs
     * @param list<Solid>           $solids   in centimetres
     * @param ?list<string>         $own      on a part's page (sc-124567), the items that carry a reference there, each kept inside $within; every item given stays in the way of their lines
     * @param ?Deadline             $deadline checked before each reference is placed, the slowest step of a crowded plan's print (sc-144347)
     */
    public function __construct(
        private array $items,
        private array $refs,
        private array $solids,
        private int $roomL,
        private float $top,
        private ?array $own = null,
        private ?Box $within = null,
        private ?Deadline $deadline = null,
    ) {
    }

    /** @return list<PlanItem> */
    private function mine(): array
    {
        if (null === $this->own) {
            return $this->items;
        }
        $own = Dict\flip($this->own);

        return Vec\filter($this->items, static fn (PlanItem $item): bool => isset($own[$item->id]));
    }

    /**
     * @param list<Chip> $chips
     * @param int        $misses how many may miss a line before the placement gives up, as one that can no longer be the best
     *
     * @return list<Ref> each table's reference on its top where the top holds it; every other off its item, the most hemmed-in first, at the nearest spot its line allows
     */
    public function place(Frame $fit, array $chips, int $misses): array
    {
        $px = $this->refSize($fit);
        $inside = $this->onTops($fit, $px, $this->within);
        $parts = $this->partsOf($fit);
        $order = $this->outsideIn($fit, $parts, $inside);
        $first = [];
        foreach (Vec\range(0, self::RETRIES) as $attempt) {
            [$placed, $squeezed] = $this->offTops($fit, $chips, $misses, $px, $inside, $parts, [...Vec\values($first), ...Vec\filter($order, static fn (PlanItem $item): bool => !isset($first[$item->id]))]);
            $missed = Iter\search($placed, static fn (Ref $ref): bool => !$ref->fits);
            if (null === $missed || !$squeezed || self::RETRIES === $attempt) {
                return [...$inside, ...$placed];
            }
            $first[$missed->id] = Iter\search($order, static fn (PlanItem $item): bool => $item->id === $missed->id) ?? throw new \LogicException($missed->id);
        }

        return $inside;
    }

    /**
     * @param list<Chip>     $chips
     * @param list<Ref>      $inside
     * @param list<Part>     $parts
     * @param list<PlanItem> $order
     *
     * @return array{list<Ref>, bool} and whether the last that missed would have found a spot 1 pt from the other references
     */
    private function offTops(Frame $fit, array $chips, int $misses, float $px, array $inside, array $parts, array $order): array
    {
        $lines = new ReferenceLines($parts);
        /** @var Grid<Box> $taken */
        $taken = new Grid();
        /** @var Grid<Segment> $drawn */
        $drawn = new Grid();
        /** @var Grid<Box> $marks */
        $marks = new Grid();
        /** @var Grid<Solid> $furniture */
        $furniture = new Grid();
        $foot = $fit->oy + $this->roomL * $fit->s + 12;

        foreach ($this->solids as $solid) {
            $on = $solid->scaled($fit->s)->moved($fit->ox, $fit->oy);
            $furniture->add($on->box, $on);
        }
        foreach ($inside as $one) {
            $taken->add($one->box, $one->box);
            $marks->add($one->box, $one->box);
            $lines->placed($one->box, null);
        }
        foreach ($chips as $chip) {
            $box = $chip->box()->moved($fit->ox, $fit->oy);
            $route = null === $chip->leader ? null : Vec\map($chip->leader, static fn (Point $p): Point => new Point($p->x + $fit->ox, $p->y + $fit->oy));
            $grown = $box->grown(1.0);
            $taken->add($grown, $grown);
            foreach (Segment::path($route ?? []) as $segment) {
                $drawn->add(ReferenceLines::boxOf($segment, 0.0), $segment);
            }
            $lines->chip($box, $route);
        }
        $sheet = new Box(Sheet::PRINTABLE, $this->top, $fit->right(), $foot);
        $within = $this->within ?? $sheet;
        $bounds = new Box(Math\maxva($within->x0, $sheet->x0), Math\maxva($within->y0, $sheet->y0), Math\minva($within->x1, $sheet->x1), Math\minva($within->y1, $sheet->y1));
        $clear = static function (Box $box) use ($furniture, $taken, $drawn): bool {
            $wide = $box->grown(1.0);

            return null === $furniture->first($wide, static fn (Solid $solid): bool => $solid->hits($wide))
                && null === $taken->first($wide, $wide->crosses(...))
                && null === $drawn->first($wide, static fn (Segment $segment): bool => $segment->cuts($wide));
        };
        $free = static fn (Box $box): bool => $clear($box) && null === $marks->first($box->grown($px / 2), static fn (Box $other): bool => self::tooNear($box, $other, $px));
        $squeezed = false;

        $placed = [];
        $missed = 0;
        foreach ($order as $item) {
            $this->deadline?->check();
            $text = $this->refs[$item->id] ?? '';
            $dot = $this->dotOf($item, $fit);
            $route = $lines->route($dot, InstrumentSans::width($text, $px), $px * self::CAP, $item->id, $bounds, $free);
            $box = $route[0] ?? self::refBox(new Point($dot->x, $dot->y + 12), $text, $px);
            $leader = $route[1] ?? [new Point($box->x0, $box->y0), $dot];
            $placed[] = new Ref($item->id, $text, $px, $box, false, null !== $route, $leader);
            if (null === $route) {
                $squeezed = null !== $lines->route($dot, InstrumentSans::width($text, $px), $px * self::CAP, $item->id, $bounds, $clear);
                if (++$missed > $misses) {
                    break;
                }
                continue;
            }
            $lines->placed($box, $leader);
            $taken->add($box, $box);
            $marks->add($box, $box);
            foreach (Segment::path($leader) as $segment) {
                $drawn->add(ReferenceLines::boxOf($segment, 0.0), $segment);
            }
        }

        return [$placed, $squeezed];
    }

    /** @return list<Box> on the paper, what a feature's name keeps off on a keyed sheet: every reference on its top, and round every dot a line will end on */
    public function keptClear(Frame $fit): array
    {
        $inside = $this->onTops($fit, $this->refSize($fit), null);
        $on = Vec\map($inside, static fn (Ref $ref): string => $ref->id);

        return [
            ...Vec\map($inside, static fn (Ref $ref): Box => $ref->box),
            ...Vec\map(
                Vec\filter($this->items, static fn (PlanItem $item): bool => !Iter\contains($on, $item->id)),
                function (PlanItem $item) use ($fit): Box {
                    $dot = $this->dotOf($item, $fit);

                    return Box::around($dot->x, $dot->y, 6.0, 6.0);
                },
            ),
        ];
    }

    public function topHolds(PlanItem $item, Frame $fit, string $text, float $px): bool
    {
        $w = (InstrumentSans::width($text, $px) - self::BEARINGS * $px) / 2;
        $h = $px * self::CAP / 2;

        if (null === $item->shape) {
            return false;
        }
        if ($item->shape->isRound()) {
            return Math\sqrt($w ** 2 + $h ** 2) <= $item->widthCm / 2 * $fit->s - self::STROKE - self::CLEAR;
        }
        $ex = $item->widthCm / 2 * $fit->s - self::STROKE - self::CLEAR;
        $ey = $item->lengthCm / 2 * $fit->s - self::STROKE - self::CLEAR;

        return Iter\all([[-$w, -$h], [$w, -$h], [$w, $h], [-$w, $h]], static function (array $corner) use ($item, $ex, $ey): bool {
            $local = FeatureMark::turn($corner[0], $corner[1], -$item->rotation);

            return Math\abs($local->x) <= $ex && Math\abs($local->y) <= $ey;
        });
    }

    public function refSize(Frame $fit): float
    {
        $others = $this->partGrid($fit);
        $tables = Vec\filter($this->mine(), fn (PlanItem $item): bool => $item->isTable() && $this->holdsClear($item, $fit, ItemReferences::LEAST_PT, $others));

        foreach ([] === $tables ? [] : self::REF_SIZES as $px) {
            if (Iter\all($tables, fn (PlanItem $item): bool => $this->holdsClear($item, $fit, $px, $others))) {
                return $px;
            }
        }

        return ItemReferences::LEAST_PT;
    }

    /** @param Grid<Part> $others */
    private function holdsClear(PlanItem $item, Frame $fit, float $px, Grid $others): bool
    {
        $text = $this->refs[$item->id] ?? '';
        if (!$this->topHolds($item, $fit, $text, $px)) {
            return false;
        }
        $box = self::refBox($fit->at($item->x, $item->y), $text, $px);
        foreach ($others->near($box) as $part) {
            if ($part->owner === $item->id) {
                continue;
            }
            if (!$part->round) {
                if ($box->crosses($part->box)) {
                    return false;
                }
                continue;
            }
            if (Math\sqrt(Math\maxva($box->x0 - $part->x, 0.0, $part->x - $box->x1) ** 2 + Math\maxva($box->y0 - $part->y, 0.0, $part->y - $box->y1) ** 2) - $part->r < self::CLEAR) {
                return false;
            }
        }

        return true;
    }

    /** @return Grid<Part> */
    private function partGrid(Frame $fit): Grid
    {
        /** @var Grid<Part> $grid */
        $grid = new Grid();
        foreach ($this->partsOf($fit) as $part) {
            $grid->add($part->box, $part);
        }

        return $grid;
    }

    public function dotOf(PlanItem $item, Frame $fit): Point
    {
        $centre = $fit->at($item->x, $item->y);
        if (!$item->row || [] === $item->chairs) {
            return $centre;
        }
        $chair = $item->chairs[(int) Math\floor((Iter\count($item->chairs) - 1) / 2)];
        $turned = FeatureMark::turn($chair->x, $chair->y, $item->rotation);

        return new Point($centre->x + $turned->x * $fit->s, $centre->y + $turned->y * $fit->s);
    }

    /** @return list<Part> every table's top and every chair, on the paper */
    public function partsOf(Frame $fit): array
    {
        $parts = [];
        $chairR = FloorGeometry::CHAIR_RADIUS_CM * $fit->s;

        foreach ($this->items as $item) {
            $centre = $fit->at($item->x, $item->y);
            if (null !== $item->shape && $item->shape->isRound()) {
                $r = $item->widthCm / 2 * $fit->s;
                $parts[] = new Part($item->id, true, $centre->x, $centre->y, $r, Box::around($centre->x, $centre->y, 2 * $r, 2 * $r));
            } elseif (null !== $item->shape) {
                $w = $item->widthCm / 2 * $fit->s;
                $l = $item->lengthCm / 2 * $fit->s;
                $corners = Vec\map([[-$w, -$l], [$w, -$l], [$w, $l], [-$w, $l]], static fn (array $one): Point => FeatureMark::turn($one[0], $one[1], $item->rotation));
                $xs = Vec\map($corners, static fn (Point $p): float => $p->x);
                $ys = Vec\map($corners, static fn (Point $p): float => $p->y);
                $parts[] = new Part($item->id, false, $centre->x, $centre->y, 0.0, new Box($centre->x + Math\min($xs), $centre->y + Math\min($ys), $centre->x + Math\max($xs), $centre->y + Math\max($ys)));
            }
            foreach ($item->chairs as $chair) {
                $turned = FeatureMark::turn($chair->x, $chair->y, $item->rotation);
                $x = $centre->x + $turned->x * $fit->s;
                $y = $centre->y + $turned->y * $fit->s;
                $parts[] = new Part($item->id, true, $x, $y, $chairR, Box::around($x, $y, 2 * $chairR, 2 * $chairR));
            }
        }

        return $parts;
    }

    /** @return list<Ref> on a part's page (sc-149337), only those wholly inside $within: a table on a cut is labelled beside it instead */
    private function onTops(Frame $fit, float $px, ?Box $within): array
    {
        $others = $this->partGrid($fit);
        $out = [];
        foreach ($this->mine() as $item) {
            $text = $this->refs[$item->id] ?? '';
            $box = self::refBox($fit->at($item->x, $item->y), $text, $px);
            $kept = null === $within || ($box->x0 >= $within->x0 && $box->x1 <= $within->x1 && $box->y0 >= $within->y0 && $box->y1 <= $within->y1);
            $apart = Iter\all($out, static fn (Ref $other): bool => !self::tooNear($box, $other->box, $px));
            if ($kept && $apart && $item->isTable() && $this->holdsClear($item, $fit, $px, $others)) {
                $out[] = new Ref($item->id, $text, $px, $box, true, true, null);
            }
        }

        return $out;
    }

    /**
     * @param list<Part> $parts
     * @param list<Ref>  $inside
     *
     * @return list<PlanItem> those off their tops, the most other tops and chairs round their dot first, so the ways out of a crowd go to those with no other
     */
    private function outsideIn(Frame $fit, array $parts, array $inside): array
    {
        $on = Vec\map($inside, static fn (Ref $ref): string => $ref->id);
        $near = new Grid();
        foreach ($parts as $part) {
            $near->add($part->box, $part);
        }
        $order = Vec\filter($this->mine(), static fn (PlanItem $item): bool => !Iter\contains($on, $item->id));
        $crowd = Vec\map($order, function (PlanItem $item) use ($fit, $near): int {
            $dot = $this->dotOf($item, $fit);

            return Iter\count(Vec\filter(Vec\values($near->near(Box::around($dot->x, $dot->y, 48.0, 48.0))), static fn (Part $part): bool => $part->owner !== $item->id));
        });
        $ranked = Vec\sort(Vec\keys($order), static fn (int $a, int $b): int => [$crowd[$b], $a] <=> [$crowd[$a], $b]);

        return Vec\map($ranked, static fn (int $at): PlanItem => $order[$at]);
    }

    /** sc-158577: two references whose heights overlap keep half the reference size apart, so "1" beside "3" never reads as "13"; one wholly above or below another keeps the 1 pt it keeps from everything */
    private static function tooNear(Box $box, Box $other, float $px): bool
    {
        $share = $box->y0 < $other->y1 && $other->y0 < $box->y1;

        return $share && Math\maxva($other->x0 - $box->x1, $box->x0 - $other->x1) < $px / 2;
    }

    private static function refBox(Point $at, string $text, float $px): Box
    {
        return Box::around($at->x, $at->y, InstrumentSans::width($text, $px), $px * self::CAP);
    }
}
