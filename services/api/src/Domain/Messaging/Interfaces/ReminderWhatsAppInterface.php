<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Entity\Event;
use Symfony\Component\Uid\Uuid;

/** Reminders to answer by WhatsApp (sc-181859), which an invitation's check can tick: on once the invitation goes. */
interface ReminderWhatsAppInterface
{
    public function whatsAppTickedBy(Event $event, Uuid $by, string $name): void;
}
