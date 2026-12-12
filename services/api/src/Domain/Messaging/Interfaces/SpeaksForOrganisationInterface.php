<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

/** A type written to one person who is not a member, on an organisation's behalf, though its audience is one person: a stop of the organisation's messages holds it back (sc-156159). */
interface SpeaksForOrganisationInterface
{
    public function speaksForOrganisation(): bool;
}
