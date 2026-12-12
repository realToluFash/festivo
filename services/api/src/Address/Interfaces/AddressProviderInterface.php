<?php

declare(strict_types=1);

namespace App\Address\Interfaces;

use App\Address\Exception\AddressNotFound;
use App\Address\Model\Address;
use App\Address\Model\Suggestion;

/** `$session` ties a planner's suggestions to the pick that ends them, as one billed session (sc-141233). */
interface AddressProviderInterface
{
    /** @return list<Suggestion> */
    public function suggest(string $query, ?string $countryCode, string $session): array;

    /** @throws AddressNotFound */
    public function resolve(string $id, string $session): Address;
}
