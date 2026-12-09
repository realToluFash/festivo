<?php

declare(strict_types=1);

namespace App\Enum;

/** Whether an assistant tool may change anything: a read tool that tries is failed and rolled back (sc-79). */
enum ToolAccess: string
{
    case Read = 'read';
    case Write = 'write';
}
