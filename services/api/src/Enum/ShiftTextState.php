<?php

declare(strict_types=1);

namespace App\Enum;

/** Where a change notice by text stands (sc-96965): handed to Twilio, reported sent, or not delivered. */
enum ShiftTextState: string
{
    case HandedOver = 'handed_over';
    case Sent = 'sent';
    case NotDelivered = 'not_delivered';
}
