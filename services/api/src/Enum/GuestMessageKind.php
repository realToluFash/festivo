<?php

declare(strict_types=1);

namespace App\Enum;

enum GuestMessageKind: string
{
    case Message = 'message';
    case Invitation = 'invitation';
    case Answer = 'answer';
    case Change = 'change';
}
