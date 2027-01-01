<?php

declare(strict_types=1);

namespace App\Enum;

/** Where the Apple authorisation of an account being deleted stands. */
enum AppleRevocation: string
{
    case NotLinked = 'not_linked';
    case Waiting = 'waiting';
    case Revoked = 'revoked';
    /** Nothing Soirely holds can revoke it: the person removes it in their Apple Account's settings. */
    case ByHand = 'by_hand';
}
