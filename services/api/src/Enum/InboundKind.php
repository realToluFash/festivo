<?php

declare(strict_types=1);

namespace App\Enum;

/** What an inbound line is: words for the hosts, or a stop or start keyword, which the conversation shows as a line and never waits on (sc-3976). */
enum InboundKind: string
{
    case Message = 'message';
    case Stopped = 'stopped';
    case Started = 'started';
}
