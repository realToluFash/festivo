<?php

declare(strict_types=1);

namespace App\Enum;

/** What an assistant tool may do: read, or return a proposal a person accepts through the area's own API. Neither may save a change; one that tries is failed and rolled back (sc-79, sc-3985). */
enum ToolAccess: string
{
    case Read = 'read';
    case Propose = 'propose';
}
