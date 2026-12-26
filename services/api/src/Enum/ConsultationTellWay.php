<?php

declare(strict_types=1);

namespace App\Enum;

/** How a planner passed a consultation on to the client: their own WhatsApp, their own mail app, or the clipboard (sc-37133). */
enum ConsultationTellWay: string
{
    case WhatsApp = 'whatsapp';
    case Email = 'email';
    case Copy = 'copy';
}
