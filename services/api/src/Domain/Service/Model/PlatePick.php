<?php

declare(strict_types=1);

namespace App\Domain\Service\Model;

use App\Entity\MenuDish;
use App\Entity\MenuDishVariant;

/** A dish for one guest's plate, and its variant when it has variants (sc-105404). */
final readonly class PlatePick
{
    public function __construct(
        public MenuDish $dish,
        public ?MenuDishVariant $variant,
    ) {
    }

    /** @return ?list<string> null is never stated */
    public function contains(): ?array
    {
        return null === $this->variant ? $this->dish->getAllergens() : $this->variant->getAllergens();
    }

    /** @return list<string> */
    public function suitable(): array
    {
        return null === $this->variant ? $this->dish->getDiets() : $this->variant->getDiets();
    }

    /** @return array{name: string, variant: ?string} */
    public function named(): array
    {
        return ['name' => $this->dish->getName(), 'variant' => $this->variant?->getName()];
    }

    public function is(?self $other): bool
    {
        return null !== $other
            && $this->dish->getId()->equals($other->dish->getId())
            && $this->variant?->getId()->toRfc4122() === $other->variant?->getId()->toRfc4122();
    }
}
