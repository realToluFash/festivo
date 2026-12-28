<?php

declare(strict_types=1);

namespace App\Domain\Event;

use App\Address\AddressLookup;
use App\Address\Model\Address;
use App\Domain\Event\Model\Venue;
use App\Entity\User;
use Psl\Str;

/** A venue as the form sends it, made into what an event stores (sc-3589). */
final readonly class VenueResolver
{
    public function __construct(
        private AddressLookup $addressLookup,
    ) {
    }

    /**
     * A picked address keeps the words as typed, with the parts and place ID of the pick this planner made, and never its coordinates (sc-141233).
     * A pick the planner never made, or one no longer held, is kept as typed; one sent back with its words unchanged keeps what it was saved with.
     *
     * @param array{name?: ?string, address?: ?string, addressId?: ?string}|null $typed
     */
    public function resolve(?array $typed, ?Venue $held, User $by): ?Venue
    {
        $name = Str\trim($typed['name'] ?? '');
        $address = Str\trim($typed['address'] ?? '');

        if ('' === $name && '' === $address) {
            return null;
        }

        return new Venue(
            '' === $name ? null : $name,
            '' === $address ? null : $this->address($address, $typed['addressId'] ?? null, $held?->address, $by),
        );
    }

    /** The pick a saved venue came from is spent: nothing of the provider's answer outlives the save. */
    public function saved(?Venue $venue, User $by): void
    {
        $placeId = $venue?->address?->placeId;

        if (null !== $placeId) {
            $this->addressLookup->release($by->getId()->toRfc4122(), $placeId);
        }
    }

    private function address(string $typed, ?string $id, ?Address $held, User $by): Address
    {
        if (null === $id || '' === $id) {
            return null !== $held && $held->formatted === $typed ? $held : new Address($typed);
        }

        if (null !== $held && $held->placeId === $id && $held->formatted === $typed) {
            return $held;
        }

        $picked = $this->addressLookup->held($by->getId()->toRfc4122(), $id);

        return null === $picked ? new Address($typed) : new Address(
            formatted: $typed,
            line1: $picked->line1,
            line2: $picked->line2,
            city: $picked->city,
            region: $picked->region,
            postalCode: $picked->postalCode,
            countryCode: $picked->countryCode,
            placeId: $id,
        );
    }
}
