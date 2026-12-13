<?php

declare(strict_types=1);

namespace App\Domain\Menu\Model;

/** Edit dish's Cost per cover as sent (sc-100): the price in the event's currency, null to leave it unpriced, and whether the library takes it too. */
final readonly class DishCost
{
    public function __construct(
        public ?LastPrice $price,
        public bool $toLibrary,
    ) {
    }
}
