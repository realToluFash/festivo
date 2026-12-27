<?php

declare(strict_types=1);

namespace App\Enum;

/** Where a cue text's one correction stands (sc-14700): due while the changes since the text put its cue 10 minutes or more later, queued once it is handed to the outbox, dropped when its cue started first. */
enum CueCorrection: string
{
    case Due = 'due';
    case Queued = 'queued';
    case Dropped = 'dropped';
}
