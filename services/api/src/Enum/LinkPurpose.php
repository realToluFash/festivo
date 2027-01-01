<?php

declare(strict_types=1);

namespace App\Enum;

/** What an event link opens; the value also signs its token, so a token made for one purpose never opens another. */
enum LinkPurpose: string
{
    case RoomScreen = 'screen-link';
    case Cues = 'cue-link';
    case Crew = 'crew-link';
}
