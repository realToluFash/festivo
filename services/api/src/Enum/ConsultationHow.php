<?php

declare(strict_types=1);

namespace App\Enum;

/** How a consultation is held, in the order Book a consultation offers them (sc-31228). */
enum ConsultationHow: string
{
    case InPerson = 'in_person';
    case VideoCall = 'video_call';
    case PhoneCall = 'phone_call';
}
