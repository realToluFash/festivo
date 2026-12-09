<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** sc-124567: a part's page, in points: its paper, where the plan starts under the head, the one scale every part page shares, the part and the frame its neighbours' strips widen it to, its own items with their references and key, the neighbours' items it draws grey, the key plan and the match lines. */
final readonly class PartPage
{
    /**
     * @param list<PlanItem>  $own
     * @param list<PlanItem>  $grey
     * @param list<Ref>       $refs
     * @param list<MatchLine> $matches
     */
    public function __construct(
        public PartCell $cell,
        public float $w,
        public float $h,
        public float $top,
        public Frame $fit,
        public Box $part,
        public Box $frame,
        public array $own,
        public array $grey,
        public array $refs,
        public Key $key,
        public Box $keyPlan,
        public array $matches,
    ) {
    }

    public function landscape(): bool
    {
        return $this->w >= $this->h;
    }
}
