<?php

declare(strict_types=1);

namespace App\Enum;

/** Where an enquiry stands (sc-31226): Open until it is closed as lost, or made an event by sc-31232. */
enum EnquiryStatus: string
{
    case Open = 'open';
    case Won = 'won';
    case Lost = 'lost';
}
