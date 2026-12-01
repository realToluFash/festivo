<?php

declare(strict_types=1);

namespace App\Enum;

/** How a guest told the host who recorded their agreement to WhatsApp (sc-3950). */
enum WhatsAppConsentHow: string
{
    case InPerson = 'inPerson';
    case ByPhone = 'byPhone';
    case InWriting = 'inWriting';
}
