<?php

declare(strict_types=1);

namespace App\Enum;

/** Who pays for a text, which decides the provider account it goes from (sc-556): neither is ever sent from the other's. */
enum TextPayer
{
    /** The codes Soirely pays for: phone verification, account recovery and staff sign-in. */
    case Soirely;

    /** Everything an organisation pays for in credits (sc-3946), a cue link's code (sc-14611) among them. */
    case Organisation;
}
