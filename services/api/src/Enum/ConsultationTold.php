<?php

declare(strict_types=1);

namespace App\Enum;

/** The message Tell {client} writes for a consultation (sc-37133). */
enum ConsultationTold: string
{
    case Booked = 'booked';
    case Changed = 'changed';
    case Cancelled = 'cancelled';
}
