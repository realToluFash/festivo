<?php

declare(strict_types=1);

namespace App\Domain\Menu\Model;

/** Edit dish's Cost per cover as sent (sc-100): the price in the event's currency, null to leave it unpriced, whether the library takes it too, and the event's currency it was checked against. */
final readonly class DishCost
{
    public function __construct(
        public ?LastPrice $price,
        public bool $toLibrary,
        public string $checkedIn,
    ) {
    }
}
