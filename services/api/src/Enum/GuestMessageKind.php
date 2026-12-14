<?php

declare(strict_types=1);

namespace App\Enum;

/** What a guest message is: the hosts' own words (sc-3942), Soirely's invitation with the hosts' optional note as its body (sc-3971), or the hosts' answer in one guest's conversation (sc-3976). */
enum GuestMessageKind: string
{
    case Message = 'message';
    case Invitation = 'invitation';
    case Answer = 'answer';
}
