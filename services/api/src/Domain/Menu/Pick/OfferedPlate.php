<?php

declare(strict_types=1);

namespace App\Domain\Menu\Pick;

use App\Enum\NeedKind;
use Psl\Iter;
use Psl\Vec;

/** @phpstan-import-type GuestDish from GuestMenu */
final readonly class OfferedPlate
{
    /**
     * @param GuestDish    $dish
     * @param list<string> $diets
     */
    private function __construct(
        private array $dish,
        private array $diets,
    ) {
    }

    /**
     * @param GuestDish $dish
     *
     * @return list<self> the dish, or each of its Everyone variants in its place
     */
    public static function of(array $dish): array
    {
        return [] === $dish['variants']
            ? [new self($dish, $dish['diets'])]
            : Vec\map($dish['variants'], static fn (array $variant): self => new self([...$dish, 'variants' => [$variant]], $variant['diets']));
    }

    /** An allergy by the guest's own meal step (sc-3907), a diet only by its Suitable for mark (sc-1362). */
    public function suits(NeedKind $kind, string $code): bool
    {
        return NeedKind::Diet === $kind
            ? Iter\contains($this->diets, $code)
            : !GuestMenu::ruledOut($this->dish, [$code]);
    }
}
