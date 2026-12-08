<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Chip;
use App\Domain\Seating\Print\Model\Frame;
use App\Domain\Seating\Print\Model\Key;
use App\Domain\Seating\Print\Model\PlanItem;
use App\Domain\Seating\Print\Model\Ref;
use App\Domain\Seating\Print\Model\Sheet;
use App\Domain\Seating\Print\Model\Solid;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use Closure;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** sc-111738's crowded Floor plan, as the design demo's printKey.ts lays it out: every table, row and seat carries its reference, on its own top where the top holds it at 7 pt and else off it on a line, and the key sits beside the plan at the largest of 8, 7.5 and 7 pt that gives every reference off its top a line and every feature's name a place clear of tables and chairs, and leaves every table's reference its top can hold on it. A label's box keeps LEADING_SLACK of leading under its 12 pt line, which may meet a chair, as sc-5032's own sample does. */
final readonly class KeyedSheet
{
    private ReferencePlacement $marks;

    public const float LEADING_SLACK = 3.0;

    public const float PLAN_LEFT = 36.0;

    private const array KEY_SIZES = [8.0, 7.5, 7.0];

    private const float BAND_GAP = 4.0;

    private const float BAND_DROP = 4.0;

    /**
     * @param list<PlanItem>                                       $items   tables, rows, then single seats, each in reading order
     * @param array<string, string>                                $refs
     * @param list<Solid>                                          $solids  each item with its chairs, in centimetres
     * @param Closure(Frame, list<Box>, ?bool, float=): list<Chip> $chipsAt the features' names placed clear of the boxes given, in points from the room's inside top-left; with a bool, a name the side margins hold only on a smaller plan goes above or below the plan, in the nearer band only when true, the band above reaching the float higher than the paper lets it
     */
    public function __construct(
        private array $items,
        private array $refs,
        array $solids,
        private int $roomW,
        private int $roomL,
        private float $top,
        private float $under,
        private Closure $chipsAt,
    ) {
        $this->marks = new ReferencePlacement($items, $refs, $solids, $roomL, $top);
    }

    /**
     * @param list<Box>   $labels sc-5032's names and counts, on the paper
     * @param list<Solid> $solids on the paper, each the item its label at the same index names, which sits under its own chairs
     */
    public static function crowded(array $labels, array $solids, float $paperW): bool
    {
        foreach ($labels as $at => $box) {
            if ($box->x0 < Sheet::PRINTABLE || $box->x1 > $paperW - Sheet::PRINTABLE) {
                return true;
            }
            foreach ($labels as $next => $other) {
                if ($next > $at && $box->crosses($other)) {
                    return true;
                }
            }
            $ink = new Box($box->x0, $box->y0 + self::LEADING_SLACK, $box->x1, $box->y1 - self::LEADING_SLACK);
            if (Iter\any(Vec\filter_with_key($solids, static fn (int $of, Solid $solid): bool => $of !== $at), static fn (Solid $solid): bool => $solid->hits($ink))) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param Closure(float): Key $keyAt the key at a size
     *
     * @return array{Frame, list<Chip>, list<Ref>, Key}
     */
    public function layout(Closure $keyAt, float $w, float $h): array
    {
        return $this->tryLayout($keyAt, $w, $h) ?? throw new ApiException(ErrorCode::SeatingPlanTooDense, 'seating.plan_too_dense');
    }

    /**
     * @param Closure(float): Key $keyAt the key at a size
     *
     * @return ?array{Frame, list<Chip>, list<Ref>, Key} null when some reference or feature's name finds no place on one page
     */
    public function tryLayout(Closure $keyAt, float $w, float $h): ?array
    {
        $tables = Vec\filter($this->items, static fn (PlanItem $item): bool => $item->isTable());
        $best = null;
        $most = -1;
        $fewest = \PHP_INT_MAX;
        $missed = static fn (array $refs): int => Iter\count(Vec\filter($refs, static fn (Ref $ref): bool => !$ref->fits));

        foreach (self::KEY_SIZES as $px) {
            $d0 = \microtime(true);
            $key = $keyAt($px);
            $GLOBALS['diag'][] = 'key' . $px . '=' . \round(\microtime(true) - $d0, 2) . ($key->fits ? '' : '!');
            if ($key->x0 - PlanKey::GAP <= self::PLAN_LEFT) {
                continue;
            }
            $dc = \microtime(true);
            $start = $this->keyedFit($key, $w, $h);
            $could = Iter\count(Vec\filter($tables, fn (PlanItem $item): bool => $this->marks->topHolds($item, $start, $this->refs[$item->id] ?? '', ItemReferences::LEAST_PT)));

            if (null !== $best && (!$key->fits || (0 === $fewest && $could <= $most))) {
                continue;
            }
            $d0 = \microtime(true);
            $GLOBALS['diag'][] = 'could=' . $could . '/' . \round($d0 - $dc, 2);
            [$fit, $chips] = $this->chipsBeside($start);
            $GLOBALS['diag'][] = 'beside=' . \round(\microtime(true) - $d0, 2);
            $d0 = \microtime(true);
            $refs = $this->marks->place($fit, $chips, 0);
            $GLOBALS['diag'][] = 'place=' . \round(\microtime(true) - $d0, 2) . '/' . Iter\count($refs);
            $slack = $h - $this->under - ($fit->oy + $this->roomL * $fit->s);

            if ($missed($refs) > 0 && $slack > 1) {
                [$lowerFit, $lowerChips] = $this->chipsBeside($start->with(oy: $start->oy + $slack));
                $d0 = \microtime(true);
                $moved = $this->marks->place($lowerFit, $lowerChips, 0);
                $GLOBALS['diag'][] = 'lower=' . \round(\microtime(true) - $d0, 2);
                if ($missed($moved) < $missed($refs)) {
                    [$fit, $chips, $refs] = [$lowerFit, $lowerChips, $moved];
                }
            }
            $inside = Iter\count(Vec\filter($refs, static fn (Ref $ref): bool => $ref->inside));
            $misses = $missed($refs) + Iter\count(Vec\filter($chips, fn (Chip $one): bool => $this->unplaced($fit, $one)));

            if (null === $best || ($key->fits && ($misses < $fewest || ($misses === $fewest && $inside > $most)))) {
                $best = [$fit, $chips, $refs, $key];
                $most = $inside;
                $fewest = $misses;
            }
            if ($key->fits && 0 === $misses && $inside === Iter\count($tables)) {
                break;
            }
        }

        if (null === $best || 0 < $fewest || $this->unplaced($best[0], ...$best[1])) {
            return null;
        }

        return $best;
    }

    private function keyedFit(Key $key, float $w, float $h): Frame
    {
        $x1 = $key->x0 - PlanKey::GAP;
        $s = Math\minva(($x1 - self::PLAN_LEFT) / Math\maxva(1, $this->roomW), ($h - $this->top - $this->under) / Math\maxva(1, $this->roomL));
        $mid = (self::PLAN_LEFT + $x1) / 2;

        return new Frame($s, $mid - $this->roomW * $s / 2, $this->top, $w, $h, $mid, $key->x0 - PlanKey::GAP / 2);
    }

    /** @return array{Frame, list<Chip>} beside a key the plan moves away from the side a margin name runs over, and draws smaller by the overrun where moving back would only trade one side's for the other's; before it draws smaller for a name with no room, a name goes above or below the plan, and only what still does not fit draws it smaller */
    private function chipsBeside(Frame $start): array
    {
        $fit = $start;
        $chips = ($this->chipsAt)($fit, $this->marks->keptClear($fit), null);
        $moved = 0;

        for ($tries = 0; $tries < 24 && [] !== $chips; ++$tries) {
            [$left, $right] = $this->overBesideWalls($fit, ...$chips);
            if ($left <= 0 && $right <= 0) {
                break;
            }
            $wide = $this->roomW * $fit->s;
            $toward = $left > $right ? 1 : -1;
            if ($left + $right < 0 && $toward === -$moved) {
                $by = Math\maxva($left, $right) + 1;
                $s = ($wide - 2 * $by) / Math\maxva(1, $this->roomW);
                $fit = $fit->with(s: $s, ox: $fit->ox + $by);
                $moved = 0;
            } elseif ($left + $right < 0) {
                $ox = $fit->ox + ($left - $right) / 2;
                $fit = $fit->with(ox: $ox, mid: $ox + $wide / 2);
                $moved = $toward;
            } else {
                $banded = $this->intoBands($fit);
                if (null !== $banded) {
                    return $banded;
                }
                $s = Math\maxva(0.01, ($wide - $left - $right - 2) / Math\maxva(1, $this->roomW));
                if ($s >= $fit->s && $left <= 0) {
                    break;
                }
                $ox = $fit->ox + Math\maxva(0.0, $left) + 1;
                $fit = $fit->with(s: $s, ox: $ox, mid: $ox + $this->roomW * $s / 2);
                $moved = 0;
            }
            $chips = ($this->chipsAt)($fit, $this->marks->keptClear($fit), null);
        }

        return [$fit, $chips];
    }

    /** @return ?array{Frame, list<Chip>} */
    private function intoBands(Frame $fit): ?array
    {
        $slack = Math\maxva(0.0, $fit->h - $this->under - ($fit->oy + $this->roomL * $fit->s));
        $first = Math\maxva(0.0, $this->top + FeatureChips::LINE + 3 + self::BAND_GAP - $fit->oy);
        $drops = [0.0];
        for ($d = $first; $d < $slack; $d += self::BAND_DROP) {
            if ($d > 0) {
                $drops[] = $d;
            }
        }
        if ($slack > 0) {
            $drops[] = $slack;
        }

        $fits = fn (Frame $at, array $chips): bool => Iter\all($this->over($at, ...$chips), static fn (float $past): bool => $past <= 0) && Iter\all($chips, static fn (Chip $one): bool => $one->fits);
        foreach ([true, false] as $nearOnly) {
            $widest = ($this->chipsAt)($fit, $this->marks->keptClear($fit), $nearOnly, Math\maxva(0.0, $slack));
            if (!$fits($fit, $widest)) {
                continue;
            }
            $needs = $nearOnly ? Math\maxva(0.0, 0.0, ...Vec\map(Vec\filter($widest, static fn (Chip $one): bool => 'band' === $one->where && $one->y < 0), fn (Chip $one): float => $this->top - $fit->oy - $one->box()->y0)) : 0.0;
            foreach (Vec\filter($drops, static fn (float $d): bool => $d + 1e-6 >= $needs) as $d) {
                $at = $fit->with(oy: $fit->oy + $d);
                $chips = ($this->chipsAt)($at, $this->marks->keptClear($at), $nearOnly);
                if ($fits($at, $chips)) {
                    return [$at, $chips];
                }
            }
        }

        return null;
    }

    private function unplaced(Frame $fit, Chip ...$chips): bool
    {
        return Iter\any($chips, static fn (Chip $one): bool => !$one->fits) || Iter\any($this->over($fit, ...$chips), static fn (float $past): bool => $past > 0);
    }

    /** @return array{float, float} how far the names run past the paper's 12 pt edges, a margin name measured from beside its wall, never from a spot further out that it took for want of one there */
    private function overBesideWalls(Frame $fit, Chip ...$chips): array
    {
        $wide = $this->roomW * $fit->s;

        return $this->over($fit, ...Vec\map($chips, static fn (Chip $one): Chip => 'margin' !== $one->where ? $one : new Chip(
            $one->kind,
            $one->lines,
            $one->x < 0 ? -FeatureChips::MARGIN_GAP - $one->w / 2 : $wide + FeatureChips::MARGIN_GAP + $one->w / 2,
            $one->y,
            $one->w,
            $one->h,
            $one->where,
            $one->leader,
            $one->fits,
            $one->full,
            $one->gaps,
        )));
    }

    /** @return array{float, float} how far the names, and the room's own walls drawn outside it, run past the paper's 12 pt edge on the left and the names' reach beside the key on the right */
    private function over(Frame $fit, Chip ...$chips): array
    {
        $left = Sheet::PRINTABLE - ($fit->ox - FloorPlanPaper::WALL_PT);
        $right = $fit->ox + $this->roomW * $fit->s + FloorPlanPaper::WALL_PT - $fit->right();
        foreach ($chips as $one) {
            $left = Math\maxva($left, Sheet::PRINTABLE - ($fit->ox + $one->box()->x0));
            $right = Math\maxva($right, $fit->ox + $one->box()->x1 - $fit->right());
        }

        return [$left, $right];
    }
}
