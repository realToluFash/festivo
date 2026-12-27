<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** sc-124567: a part's page, in points: its paper, where the plan starts under the head, the one scale every part page shares, the part and the frame its neighbours' strips widen it to, where its own items are cut off (sc-149337: 2 pt past a strip, the paper at an outer wall), its own items with their references and key, the neighbours' items it draws grey, the key plan and the match lines; sc-145401: the names of the features inside its part, and the features it draws grey because only the strips past its match lines show them. */
final readonly class PartPage
{
    /**
     * @param list<PlanItem>  $own
     * @param list<PlanItem>  $grey
     * @param list<Ref>       $refs
     * @param list<MatchLine> $matches
     * @param list<Chip>      $chips        on the paper
     * @param list<int>       $greyFeatures each by its place in the room's features
     */
    public function __construct(
        public PartCell $cell,
        public float $w,
        public float $h,
        public float $top,
        public Frame $fit,
        public Box $part,
        public Box $frame,
        public Box $reach,
        public array $own,
        public array $grey,
        public array $refs,
        public Key $key,
        public Box $keyPlan,
        public array $matches,
        public array $chips = [],
        public array $greyFeatures = [],
    ) {
    }

    public function landscape(): bool
    {
        return $this->w >= $this->h;
    }
}
