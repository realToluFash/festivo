<?php

declare(strict_types=1);

namespace App\Enum;

enum ToolCallOutcome: string
{
    case Answered = 'answered';
    case NotFound = 'not_found';
    case Refused = 'refused';
    case Failed = 'failed';
}
