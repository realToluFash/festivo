<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Chip;
use App\Domain\Seating\Print\Model\FeatureMark;
use App\Domain\Seating\Print\Model\Frame;
use App\Domain\Seating\Print\Model\Key;
use App\Domain\Seating\Print\Model\MatchLine;
use App\Domain\Seating\Print\Model\Part;
use App\Domain\Seating\Print\Model\PartCell;
use App\Domain\Seating\Print\Model\PartPage;
use App\Domain\Seating\Print\Model\PlanItem;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Ref;
use App\Domain\Seating\Print\Model\Segment;
use App\Domain\Seating\Print\Model\Sheet;
use App\Domain\Seating\Print\Model\Solid;
use App\Domain\Seating\Print\Model\Wording;
use App\Pdf\Deadline;
use Closure;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

/** sc-124567, as the design demo's printParts.ts lays it out: a plan sc-111738's keyed sheet cannot label on one page prints as an overview and then a page per part, on the first grid of 2, 4, 6 and 9 equal parts on which every reference and, since sc-145401, every feature's name finds its place inside its own part at the largest of the key's 8, 7.5 and 7 pt that allows it, every part page at one scale. */
final readonly class PartedSheet
{
    /** @var list<array{int, int}> along the room's longer side, then its shorter */
    private const array GRIDS = [[2, 1], [2, 2], [3, 2], [3, 3]];

    private const array KEY_SIZES = [8.0, 7.5, 7.0];

    public const float KEY_PLAN = 44.0;

    public const float KEY_PLAN_GAP = 10.0;

    public const float BLEED = 16.0;

    public const float MATCH_PT = 8.0;

    public const float NAME_PT = 12.0;

    public const float NAME_PAD = 5.0;

    private const array ALONG = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9];

    /**
     * @param non-empty-list<Wording>  $wordings the reader's first, which the pages are drawn in, then every other language the fit makes room for (sc-144352)
     * @param array<string, Solid>     $solids   each item with its chairs, in centimetres, by its id
     * @param Closure(float): float    $topAt    where the plan starts under the head on a page this wide, in the language whose head takes most
     * @param Closure(float): float    $underAt  what stays free under the plan on a page this wide, in the language whose legend and foot take most
     * @param Closure(string): string  $nameOf   a part's name by its letter
     * @param array<string, list<Box>> $spacesOf each table's wheelchair spaces, in centimetres, by its id
     * @param Closure(float): float    $scaleAt  how wide the scale bar and its word run at this many points to the centimetre
     */
    public function __construct(
        private array $wordings,
        private array $solids,
        private int $roomW,
        private int $roomL,
        private Closure $topAt,
        private Closure $underAt,
        private Closure $nameOf,
        private array $spacesOf = [],
        private ?Closure $scaleAt = null,
        private ?Deadline $deadline = null,
    ) {
    }

    /** @return ?array{int, int, list<PartPage>} the grid's columns and rows and its pages; null when 9 parts still cannot place every reference and feature's name */
    public function layout(float $short, float $long): ?array
    {
        if ($this->dotUnderAnother()) {
            return null;
        }
        $wide = $this->roomW >= $this->roomL;

        foreach (self::GRIDS as [$along, $across]) {
            [$cols, $rows] = $wide ? [$along, $across] : [$across, $along];
            foreach (self::KEY_SIZES as $px) {
                $pages = $this->tryGrid($short, $long, $cols, $rows, $px);
                if (null !== $pages) {
                    return [$cols, $rows, $pages];
                }
            }
        }

        return null;
    }

    /** @return list<PartCell> */
    public static function cells(int $roomW, int $roomL, int $cols, int $rows): array
    {
        $cw = $roomW / $cols;
        $cl = $roomL / $rows;

        return Vec\map(Vec\range(0, $cols * $rows - 1), static function (int $at) use ($cols, $cw, $cl): PartCell {
            $col = $at % $cols;
            $row = Math\div($at, $cols);

            return new PartCell(self::letter($at), $col, $row, new Box($col * $cw, $row * $cl, ($col + 1) * $cw, ($row + 1) * $cl));
        });
    }

    public static function letter(int $at): string
    {
        return Str\chr(65 + $at);
    }

    /**
     * @param list<PartCell>        $cells
     * @param array<string, string> $names  each part's name by its letter
     * @param list<Box>             $taken  on the paper: the features' names, kept clear
     * @param list<Solid>           $solids on the paper
     *
     * @return array<string, Box> each part's name tag on the overview, in its top-left corner or the first other one clear of a feature's name and of every table and chair
     */
    public static function nameTags(Frame $fit, array $cells, array $names, array $taken, array $solids): array
    {
        $tags = [];
        foreach ($cells as $cell) {
            $w = InstrumentSans::width($names[$cell->letter] ?? '', self::NAME_PT) * 1.04 + 2 * self::NAME_PAD;
            $h = self::NAME_PT + self::NAME_PAD;
            $part = self::onPaper($cell->box, $fit);
            $inset = 4.0;
            $boxes = Vec\map([
                [$part->x0 + $inset, $part->y0 + $inset],
                [$part->x1 - $inset - $w, $part->y0 + $inset],
                [$part->x0 + $inset, $part->y1 - $inset - $h],
                [$part->x1 - $inset - $w, $part->y1 - $inset - $h],
            ], static fn (array $at): Box => new Box($at[0], $at[1], $at[0] + $w, $at[1] + $h));
            $clear = Iter\search($boxes, static fn (Box $box): bool => !Iter\any($solids, static fn (Solid $solid): bool => $solid->hits($box)) && !Iter\any($taken, static fn (Box $one): bool => $box->crosses($one->grown(1.0))));
            $tags[$cell->letter] = $clear ?? $boxes[0];
        }

        return $tags;
    }

    public static function onPaper(Box $box, Frame $fit): Box
    {
        return new Box($fit->ox + $box->x0 * $fit->s, $fit->oy + $box->y0 * $fit->s, $fit->ox + $box->x1 * $fit->s, $fit->oy + $box->y1 * $fit->s);
    }

    /** A line ends on its item's dot, so a dot under another item's round top or chair finds no line at any scale. */
    private function dotUnderAnother(): bool
    {
        $reader = $this->wordings[0];
        $marks = new ReferencePlacement($reader->items, $reader->refs, [], $this->roomL, 0.0);
        $inCm = new Frame(1.0, 0.0, 0.0, $this->roomW, $this->roomL);
        /** @var Grid<Part> $parts */
        $parts = new Grid();
        foreach ($marks->partsOf($inCm) as $part) {
            if ($part->round) {
                $parts->add($part->box, $part);
            }
        }

        return Iter\any($reader->items, static function (PlanItem $item) use ($marks, $inCm, $parts): bool {
            $dot = $marks->dotOf($item, $inCm);

            return Iter\any($parts->near(Box::around($dot->x, $dot->y, 0.1, 0.1)), static fn (Part $part): bool => $part->owner !== $item->id && Math\sqrt(($dot->x - $part->x) ** 2 + ($dot->y - $part->y) ** 2) < $part->r);
        });
    }

    /** The part holding the item's centre; on an edge between parts, the earlier letter. */
    private function ownerOf(PlanItem $item, int $cols, int $rows): int
    {
        $at = static fn (float $v, int $length, int $count): int => (int) Math\minva($count - 1, Math\maxva(0, (int) Math\ceil($v / Math\maxva(1, $length) * $count - 1e-9) - 1));

        return $at($item->y, $this->roomL, $rows) * $cols + $at($item->x, $this->roomW, $cols);
    }

    /** @return ?list<PartPage> one grid at one key size: every part page at the one scale the tightest allows; null when a key runs off its page or a reference or a feature's name, in any language, finds no place */
    private function tryGrid(float $short, float $long, int $cols, int $rows, float $px): ?array
    {
        $cw = $this->roomW / $cols;
        $cl = $this->roomL / $rows;
        [$w, $h] = $cw >= $cl ? [$long, $short] : [$short, $long];
        $top = ($this->topAt)($w);
        $under = ($this->underAt)($w);
        $owners = Vec\map($this->wordings, function (Wording $wording) use ($cols, $rows): array {
            $owners = [];
            foreach ($wording->items as $item) {
                $owners[$this->ownerOf($item, $cols, $rows)][] = $item;
            }

            return $owners;
        });

        $drafts = [];
        foreach (self::cells($this->roomW, $this->roomL, $cols, $rows) as $at => $cell) {
            $keys = [];
            foreach ($this->wordings as $n => $wording) {
                $own = $owners[$n][$at] ?? [];
                $keys[] = ($wording->keyAt)($own, $px, $w, $h, $top + self::KEY_PLAN + self::KEY_PLAN_GAP);
                if ([] !== $own && !$keys[$n]->fits) {
                    return null;
                }
            }
            $keyX0 = Math\min(Vec\map($keys, static fn (Key $key): float => $key->x0));
            $drafts[] = [
                $cell,
                $owners[0][$at] ?? [],
                $keys[0],
                new Box(KeyedSheet::PLAN_LEFT, $top, $keyX0 - PlanKey::GAP, $h - $under),
                [
                    'top' => $cell->row > 0 ? self::BLEED : 0.0,
                    'right' => $cell->col < $cols - 1 ? self::BLEED : 0.0,
                    'bottom' => $cell->row < $rows - 1 ? self::BLEED : 0.0,
                    'left' => $cell->col > 0 ? self::BLEED : 0.0,
                ],
                $keyX0,
            ];
        }

        $s = Math\min(Vec\map($drafts, static fn (array $draft): float => Math\minva(
            ($draft[3]->x1 - $draft[3]->x0 - $draft[4]['left'] - $draft[4]['right']) / $cw,
            ($draft[3]->y1 - $draft[3]->y0 - $draft[4]['top'] - $draft[4]['bottom']) / $cl,
        )));
        if ($s <= 0) {
            return null;
        }

        $pages = [];
        $refSets = [];
        $sortedSets = [];
        $variants = [];
        $words = [];
        foreach ($this->wordings as $wording) {
            $sorted = Dict\sort_by_key($wording->refs);
            $refAt = null;
            foreach ($sortedSets as $at => $one) {
                if ($one === $sorted) {
                    $refAt = $at;
                }
            }
            if (null === $refAt) {
                $refAt = Iter\count($sortedSets);
                $sortedSets[] = $sorted;
                $refSets[] = $wording->refs;
            }
            $named = [$refAt, Vec\map($wording->features, static fn (FeatureMark $one): array => $one->lines)];
            if (!Iter\contains($words, $named)) {
                $words[] = $named;
                $variants[] = [$refAt, $wording->features];
            }
        }
        $items = $this->wordings[0]->items;

        foreach ($drafts as [$cell, $own, $key, $area, $bleed, $keyX0]) {
            $mid = ($area->x0 + $area->x1) / 2;
            $x0 = $mid - ($cw * $s + $bleed['left'] + $bleed['right']) / 2 + $bleed['left'];
            $y0 = $area->y0 + $bleed['top'];
            $fit = new Frame($s, $x0 - $cell->box->x0 * $s, $y0 - $cell->box->y0 * $s, $w, $h, $mid, $keyX0 - PlanKey::GAP / 2);
            $part = self::onPaper($cell->box, $fit);
            $frame = new Box($part->x0 - $bleed['left'], $part->y0 - $bleed['top'], $part->x1 + $bleed['right'], $part->y1 + $bleed['bottom']);
            $edge = $frame->grown(2.0);
            $reach = new Box($bleed['left'] > 0 ? $edge->x0 : 0.0, $bleed['top'] > 0 ? $edge->y0 : 0.0, $bleed['right'] > 0 ? $edge->x1 : $w, $bleed['bottom'] > 0 ? $edge->y1 : $h);
            $mine = Dict\flip(Vec\map($own, static fn (PlanItem $item): string => $item->id));
            $grey = Vec\filter($items, fn (PlanItem $item): bool => !isset($mine[$item->id]) && $this->solidOn($item, $fit)->box->crosses($frame));
            $within = new Box(
                $bleed['left'] > 0 ? $part->x0 : Sheet::PRINTABLE,
                $bleed['top'] > 0 ? $part->y0 : $top,
                $bleed['right'] > 0 ? $part->x1 : $fit->right(),
                $bleed['bottom'] > 0 ? $part->y1 : $part->y1 + 12,
            );
            $drawn = [...$own, ...$grey];
            $ratio = $this->roomW / Math\maxva(1, $this->roomL);
            $keyPlan = new Box($key->x0, $top, $key->x0 + Math\minva($key->w, self::KEY_PLAN * $ratio), $top + Math\minva(self::KEY_PLAN, $key->w / $ratio));
            $ownSolids = Vec\map($own, fn (PlanItem $item): Solid => $this->solidOn($item, $fit));
            $scale = new Box($frame->x0, $frame->y1 + 9, $frame->x0 + (null === $this->scaleAt ? 0.0 : ($this->scaleAt)($s)), $frame->y1 + 24);
            $furniture = Vec\map($drawn, fn (PlanItem $item): Solid => $this->solidOn($item, $fit));
            $spaces = Vec\flat_map($drawn, fn (PlanItem $item): array => Vec\map($this->spacesOf[$item->id] ?? [], static fn (Box $space): Box => $space->scaled($s)->moved($fit->ox, $fit->oy)));
            $sheet = new Box(Sheet::PRINTABLE, $top, $fit->right(), Math\maxva($h - $under + 12, $scale->y1));
            $refs = [];
            $chips = [];
            $matches = [];
            $placedBy = [];
            $matchesBy = [];
            foreach ($variants as $n => [$refAt, $features]) {
                if (!isset($placedBy[$refAt])) {
                    $placement = new ReferencePlacement($drawn, $refSets[$refAt], Vec\map($drawn, fn (PlanItem $item): Solid => $this->solids[$item->id]), $this->roomL, $top, Vec\keys($mine), $within, $this->deadline);
                    $placedBy[$refAt] = [] === $own ? [] : $placement->place($fit, [], 0);
                    if (Iter\any($placedBy[$refAt], static fn (Ref $ref): bool => !$ref->fits) || Iter\count($placedBy[$refAt]) < Iter\count($own)) {
                        return null;
                    }
                    $found = $this->matchesOf($cell, $cols, $rows, $part, $placedBy[$refAt], ...$ownSolids);
                    if (null === $found) {
                        return null;
                    }
                    $matchesBy[$refAt] = $found;
                }
                $placed = $placedBy[$refAt];
                $matchNames = Vec\map($matchesBy[$refAt], $this->matchBox(...));
                $pieces = Dict\map(PartPageNames::piecesIn($cell->box, ...$features), static fn (FeatureMark $one): FeatureMark => $one->onPaper($fit));
                $named = [] === $pieces ? [] : new PartPageNames($pieces, $fit, $part, $frame, $furniture, $spaces, $placed, $keyPlan, $scale, $matchNames, $sheet, $this->roomW, $this->roomL)->place();
                if (Iter\any($named, static fn (Chip $chip): bool => !$chip->fits)) {
                    return null;
                }
                if (0 === $n) {
                    [$refs, $chips, $matches] = [$placed, $named, $matchesBy[$refAt]];
                }
            }
            $pages[] = new PartPage(
                $cell,
                $w,
                $h,
                $top,
                $fit,
                $part,
                $frame,
                $reach,
                $own,
                $grey,
                $refs,
                $key,
                $keyPlan,
                $matches,
                $chips,
                PartPageNames::greyIn($cell->box, $fit, $frame, ...$this->wordings[0]->features),
            );
        }

        return $pages;
    }

    /** A match line's name as drawn, level or turned. */
    private function matchBox(MatchLine $match): Box
    {
        $half = InstrumentSans::width(($this->nameOf)($match->letter), self::MATCH_PT) * 1.04 / 2 + 2;

        return $match->upright ? Box::around($match->label->x, $match->label->y, self::MATCH_PT, 2 * $half) : Box::around($match->label->x, $match->label->y, 2 * $half, self::MATCH_PT);
    }

    private function solidOn(PlanItem $item, Frame $fit): Solid
    {
        return $this->solids[$item->id]->scaled($fit->s)->moved($fit->ox, $fit->oy);
    }

    /**
     * @param list<Ref> $refs
     *
     * @return ?list<MatchLine> each name kept off every reference and reference's line, at the first spot along its edge clear of the part's own chairs too, else the first clear of the references (sc-149337); null when an edge has no spot clear of the references
     */
    private function matchesOf(PartCell $cell, int $cols, int $rows, Box $part, array $refs, Solid ...$solids): ?array
    {
        $off = self::BLEED / 2;
        $leaders = Vec\flat_map($refs, static fn (Ref $ref): array => Segment::path($ref->leader ?? []));
        $sides = [
            [$cell->col, $cell->row - 1, new Point($part->x0, $part->y0), new Point($part->x1, $part->y0), 0.0, -$off, false],
            [$cell->col + 1, $cell->row, new Point($part->x1, $part->y0), new Point($part->x1, $part->y1), $off, 0.0, true],
            [$cell->col, $cell->row + 1, new Point($part->x0, $part->y1), new Point($part->x1, $part->y1), 0.0, $off, false],
            [$cell->col - 1, $cell->row, new Point($part->x0, $part->y0), new Point($part->x0, $part->y1), -$off, 0.0, true],
        ];
        $lines = [];
        foreach ($sides as [$col, $row, $from, $to, $across, $level, $upright]) {
            if ($col < 0 || $col >= $cols || $row < 0 || $row >= $rows) {
                continue;
            }
            $letter = self::letter($row * $cols + $col);
            $half = InstrumentSans::width(($this->nameOf)($letter), self::MATCH_PT) * 1.04 / 2 + 2;
            $spots = Vec\map(self::ALONG, static fn (float $t): Point => new Point($from->x + ($to->x - $from->x) * $t + $across, $from->y + ($to->y - $from->y) * $t + $level));
            $boxOf = static fn (Point $p): Box => $upright ? Box::around($p->x, $p->y, self::MATCH_PT, 2 * $half) : Box::around($p->x, $p->y, 2 * $half, self::MATCH_PT);
            $unlabelled = Vec\filter($spots, static function (Point $p) use ($boxOf, $refs, $leaders): bool {
                $wide = $boxOf($p)->grown(1.0);

                return !Iter\any($refs, static fn (Ref $ref): bool => $wide->crosses($ref->box)) && !Iter\any($leaders, static fn (Segment $line): bool => $line->cuts($wide));
            });
            $label = Iter\search($unlabelled, static fn (Point $p): bool => !Iter\any($solids, static fn (Solid $solid): bool => $solid->hits($boxOf($p)))) ?? $unlabelled[0] ?? null;
            if (null === $label) {
                return null;
            }
            $lines[] = new MatchLine($letter, $from, $to, $label, $upright);
        }

        return $lines;
    }
}
