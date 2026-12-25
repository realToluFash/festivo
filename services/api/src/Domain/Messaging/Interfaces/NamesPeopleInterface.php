<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

/** A type whose payload holds a person's name: it goes from the stored copy once the send is over, and the rest stays (sc-207391). */
interface NamesPeopleInterface
{
    /** @return list<string> the payload's top-level keys that hold a name, and nothing the row is found by */
    public function nameKeys(): array;
}
