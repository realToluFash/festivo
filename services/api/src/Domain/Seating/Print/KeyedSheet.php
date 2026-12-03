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
use Closure;
use LogicException;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** sc-111738's crowded Floor plan, as the design demo's printKey.ts lays it out: every table, row and seat carries its reference, on its own top where the top holds it at 7 pt and else off it on a line, and the key sits beside the plan at the largest of 8, 7.5 and 7 pt that gives every reference off its top a line and leaves every table's reference its top can hold on it. A label's box keeps LEADING_SLACK of leading under its 12 pt line, which may meet a chair, as sc-5032's own sample does. */
final readonly class KeyedSheet
{
    private ReferencePlacement $marks;

    public const float LEADING_SLACK = 3.0;

    public const float PLAN_LEFT = 36.0;

    private const array KEY_SIZES = [8.0, 7.5, 7.0];

    private const float BAND_GAP = 4.0;

    private const float BAND_DROP = 4.0;

    /**
     * @param list<PlanItem>                               $items   tables, rows, then single seats, each in reading order
     * @param array<string, string>                        $refs
     * @param list<Solid>                                  $solids  each item with its chairs, in centimetres
     * @param Closure(Frame, list<Box>, ?bool): list<Chip> $chipsAt the features' names placed clear of the boxes given, in points from the room's inside top-left; with a bool, a name the side margins hold only on a smaller plan goes above or below the plan, in the nearer band only when true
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
        $tables = Vec\filter($this->items, static fn (PlanItem $item): bool => $item->isTable());
        $best = null;
        $most = -1;
        $fewest = \PHP_INT_MAX;
        $missed = static fn (array $refs): int => Iter\count(Vec\filter($refs, static fn (Ref $ref): bool => !$ref->fits));

        foreach (self::KEY_SIZES as $px) {
            $key = $keyAt($px);
            $start = $this->keyedFit($key, $w, $h);
            $could = Iter\count(Vec\filter($tables, fn (PlanItem $item): bool => $this->marks->topHolds($item, $start, $this->refs[$item->id] ?? '', ItemReferences::LEAST_PT)));

            if (null !== $best && (!$key->fits || (0 === $fewest && $could <= $most))) {
                continue;
            }
            [$fit, $chips] = $this->chipsBeside($start);
            $refs = $this->marks->place($fit, $chips, 0);
            $slack = $h - $this->under - ($fit->oy + $this->roomL * $fit->s);

            if ($missed($refs) > 0) {
                $refs = $this->marks->place($fit, $chips, $fewest);
            }
            if ($missed($refs) > 0 && $slack > 1) {
                [$lowerFit, $lowerChips] = $this->chipsBeside($start->with(oy: $start->oy + $slack));
                $moved = $this->marks->place($lowerFit, $lowerChips, Math\minva($fewest, $missed($refs) - 1));
                if ($missed($moved) < $missed($refs)) {
                    [$fit, $chips, $refs] = [$lowerFit, $lowerChips, $moved];
                }
            }
            $inside = Iter\count(Vec\filter($refs, static fn (Ref $ref): bool => $ref->inside));
            $misses = $missed($refs);

            if (null === $best || ($key->fits && ($misses < $fewest || ($misses === $fewest && $inside > $most)))) {
                $best = [$fit, $chips, $refs, $key];
                $most = $inside;
                $fewest = $misses;
            }
            if ($key->fits && 0 === $misses && $inside === Iter\count($tables)) {
                break;
            }
        }

        return $best ?? throw new LogicException('no key size');
    }

    private function keyedFit(Key $key, float $w, float $h): Frame
    {
        $x1 = $key->x0 - PlanKey::GAP;
        $s = Math\minva(($x1 - self::PLAN_LEFT) / Math\maxva(1, $this->roomW), ($h - $this->top - $this->under) / Math\maxva(1, $this->roomL));
        $mid = (self::PLAN_LEFT + $x1) / 2;

        return new Frame($s, $mid - $this->roomW * $s / 2, $this->top, $w, $h, $mid, $key->x0 - PlanKey::GAP / 2);
    }

    /** @return array{Frame, list<Chip>} beside a key the plan moves away from the side a margin name runs over; before it draws smaller, a name goes above or below the plan, and only what still does not fit draws it smaller */
    private function chipsBeside(Frame $start): array
    {
        $fit = $start;
        $chips = ($this->chipsAt)($fit, $this->marks->keptClear($fit), null);

        for ($tries = 0; $tries < 24 && [] !== $chips; ++$tries) {
            [$left, $right] = self::over($fit, $chips);
            if ($left <= 0 && $right <= 0) {
                break;
            }
            $wide = $this->roomW * $fit->s;
            if ($left + $right < 0) {
                $ox = $fit->ox + ($left > 0 ? $left + 1 : -($right + 1));
                $fit = $fit->with(ox: $ox, mid: $ox + $wide / 2);
            } else {
                $banded = $this->intoBands($fit);
                if (null !== $banded) {
                    return $banded;
                }
                $s = Math\maxva(0.01, ($wide - $left - $right - 2) / Math\maxva(1, $this->roomW));
                $ox = $fit->ox + Math\maxva(0.0, $left) + 1;
                $fit = $fit->with(s: $s, ox: $ox, mid: $ox + $this->roomW * $s / 2);
            }
            $chips = ($this->chipsAt)($fit, $this->marks->keptClear($fit), null);
        }

        return [$fit, $chips];
    }

    /** @return ?array{Frame, list<Chip>} the plan moved down into the height the sheet leaves free, only as far as the band above needs, with every name that would have drawn it smaller above or below it: the nearer band first */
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

        foreach ([true, false] as $nearOnly) {
            foreach ($drops as $d) {
                $at = $fit->with(oy: $fit->oy + $d);
                $chips = ($this->chipsAt)($at, $this->marks->keptClear($at), $nearOnly);
                [$left, $right] = self::over($at, $chips);
                if ($left <= 0 && $right <= 0 && Iter\all($chips, static fn (Chip $one): bool => $one->fits)) {
                    return [$at, $chips];
                }
            }
        }

        return null;
    }

    /**
     * @param list<Chip> $chips
     *
     * @return array{float, float} how far the names run past the printable edge on the left and past the key on the right
     */
    private static function over(Frame $fit, array $chips): array
    {
        $left = -\INF;
        $right = -\INF;
        foreach ($chips as $one) {
            $left = Math\maxva($left, Sheet::PRINTABLE - ($fit->ox + $one->box()->x0));
            $right = Math\maxva($right, $fit->ox + $one->box()->x1 - $fit->right());
        }

        return [$left, $right];
    }
}
