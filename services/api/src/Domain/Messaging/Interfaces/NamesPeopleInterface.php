<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

/** A type whose payload holds a person's name: it goes from the stored copy once the send is over (sc-207391), or when their account is deleted if that is sooner (sc-206806), and the rest stays. */
interface NamesPeopleInterface
{
    /** @return array<string, ?string> the payload's keys that hold a name (`by.name` for one inside another) or an id or a code for the person, and nothing the row is found by once the send is over, each with the key that holds that person's account id, or null for a name the host typed and for an id or a code. An id comes after the name it finds */
    public function nameKeys(): array;
}
