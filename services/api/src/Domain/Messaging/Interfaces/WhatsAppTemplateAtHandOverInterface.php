<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Domain\Messaging\WhatsApp\Model\WhatsAppTemplateMessage;

/** A guest automatic message whose WhatsApp template is read again as it is handed over: one no longer approved as Utility in the guest's language, or to a number no longer to be sent it, goes by email instead (sc-181859). */
interface WhatsAppTemplateAtHandOverInterface
{
    /** Null when Meta could not be asked; true for a template not its own, as a collapsed Before you come's. */
    public function whatsAppAvailableAtHandOver(WhatsAppTemplateMessage $message): ?bool;
}
