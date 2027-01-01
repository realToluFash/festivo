<?php

declare(strict_types=1);

namespace App\Enum;

/** The last thing that happened to a delivered proposal (sc-3989): what bm reads the discard and stale rates from. */
enum ProposalOutcome: string
{
    case Accepted = 'accepted';
    case PartlyAccepted = 'partly_accepted';
    case Discarded = 'discarded';
    case StaleRefused = 'stale_refused';
}
