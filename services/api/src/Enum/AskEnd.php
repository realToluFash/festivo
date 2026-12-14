<?php

declare(strict_types=1);

namespace App\Enum;

/** How a guest's ask at the table ended (sc-59426). */
enum AskEnd: string
{
    case Answered = 'answered';
    case LeadChose = 'leadChose';
    case Available = 'available';
}
