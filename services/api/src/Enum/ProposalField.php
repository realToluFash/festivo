<?php

declare(strict_types=1);

namespace App\Enum;

/** What one field of a proposal's part holds; an id is loaded through the asking person's reach before the part goes back (sc-3985). */
enum ProposalField: string
{
    case EventId = 'event_id';
    case Text = 'text';
    case Number = 'number';
    case Flag = 'flag';
    case Conditions = 'conditions';
}
