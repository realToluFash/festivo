<?php

declare(strict_types=1);

namespace App\Enum;

/** Why an enquiry was closed as lost, in the order Close as lost offers them (sc-31226). */
enum EnquiryLostReason: string
{
    case ChoseSomeoneElse = 'chose_someone_else';
    case Budget = 'budget';
    case DateNotAvailable = 'date_not_available';
    case StoppedReplying = 'stopped_replying';
    case NotGoingAhead = 'not_going_ahead';
    case Other = 'other';
}
