<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Entity\Event;
use Symfony\Component\Uid\Uuid;

/** Reminders to answer by SMS (sc-163997), which an invitation's check can tick: on once the invitation goes. */
interface ReminderTextsInterface
{
    public function textsTickedBy(Event $event, Uuid $by, string $name): void;
}
