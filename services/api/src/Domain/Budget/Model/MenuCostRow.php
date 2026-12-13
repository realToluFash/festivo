<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

/** A dish or a variant in a course's table (sc-163895): a dish with variants is a head row with no guests of its own, and a null cost is unpriced, never zero. */
final readonly class MenuCostRow
{
    public const string DISH = 'dish';

    public const string VARIANT = 'variant';

    public function __construct(
        public string $id,
        public string $kind,
        public string $name,
        public ?string $dishName,
        public string $dishId,
        public ?int $guests,
        public ?int $costMinor,
    ) {
    }

    public function unpriced(): bool
    {
        return null !== $this->guests && null === $this->costMinor;
    }

    public function subtotalMinor(): ?int
    {
        return null === $this->guests || null === $this->costMinor ? null : $this->guests * $this->costMinor;
    }
}
