<?php

declare(strict_types=1);

namespace App\Enum;

/** What an inbound line is: words for the hosts, or a stop or start keyword, which the conversation shows as a line and never waits on (sc-3976). */
enum InboundKind: string
{
    case Message = 'message';
    case Stopped = 'stopped';
    case Started = 'started';
    case TapReply = 'tapReply';
    case TapNoop = 'tapNoop';
    case TapRepeat = 'tapRepeat';
    case TapSilent = 'tapSilent';

    public function isWhatsAppAnswer(): bool
    {
        return match ($this) {
            self::TapReply, self::TapNoop, self::TapRepeat => true,
            default => false,
        };
    }
}
