<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\MatchLine;
use App\Domain\Seating\Print\Model\PartCell;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Ref;
use App\Domain\Seating\Print\Model\Segment;
use App\Domain\Seating\Print\Model\Solid;
use Closure;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** sc-149337, as the design demo's matchesOf: where each match line's name sits along its edge. */
final readonly class MatchLinePlacement
{
    private const array ALONG = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9];

    /** @param non-empty-list<Closure(string): string> $namesOf a part's name by its letter, in every language: the widest takes the spot, so each language decides the same grid */
    public function __construct(private array $namesOf)
    {
    }

    /** The room a match line's name takes, level or turned, in the language whose name is widest. */
    public function boxOf(MatchLine $match): Box
    {
        return $this->boxAt($match->label, $match->letter, $match->upright);
    }

    /**
     * @param Box       $part   on the paper
     * @param list<Ref> $refs
     * @param Solid     $solids the part's own items, on the paper
     *
     * @return ?list<MatchLine> each name kept off every reference and reference's line, at the first spot along its edge clear of the part's own chairs too, else the first clear of the references; null when an edge has no spot clear of the references
     */
    public function place(PartCell $cell, int $cols, int $rows, Box $part, array $refs, Solid ...$solids): ?array
    {
        $off = PartedSheet::BLEED / 2;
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
            $letter = PartedSheet::letter($row * $cols + $col);
            $spots = Vec\map(self::ALONG, static fn (float $t): Point => new Point($from->x + ($to->x - $from->x) * $t + $across, $from->y + ($to->y - $from->y) * $t + $level));
            $unlabelled = Vec\filter($spots, function (Point $p) use ($letter, $upright, $refs, $leaders): bool {
                $wide = $this->boxAt($p, $letter, $upright)->grown(1.0);

                return !Iter\any($refs, static fn (Ref $ref): bool => $wide->crosses($ref->box)) && !Iter\any($leaders, static fn (Segment $line): bool => $line->cuts($wide));
            });
            $label = Iter\search($unlabelled, function (Point $p) use ($letter, $upright, $solids): bool {
                $box = $this->boxAt($p, $letter, $upright);

                return !Iter\any($solids, static fn (Solid $solid): bool => $solid->hits($box));
            }) ?? $unlabelled[0] ?? null;
            if (null === $label) {
                return null;
            }
            $lines[] = new MatchLine($letter, $from, $to, $label, $upright);
        }

        return $lines;
    }

    private function boxAt(Point $at, string $letter, bool $upright): Box
    {
        $widest = Math\max(Vec\map($this->namesOf, static fn (Closure $nameOf): float => InstrumentSans::width($nameOf($letter), PartedSheet::MATCH_PT)));
        $long = $widest * 1.04 + 4;

        return $upright ? Box::around($at->x, $at->y, PartedSheet::MATCH_PT, $long) : Box::around($at->x, $at->y, $long, PartedSheet::MATCH_PT);
    }
}
