<?php

declare(strict_types=1);

namespace App\Domain\Event\Interfaces;

use App\Entity\Event;
use App\Entity\User;
use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;

/** Something dated before the event that a new start can overtake: a course's choose-by date (sc-165832). */
#[AutoconfigureTag(self::TAG)]
interface EventStartMovedInterface
{
    public const string TAG = 'app.event_start_moved';

    /** Called in the transaction that saves a new start or zone, once the save is allowed; the caller flushes. */
    public function startMoved(Event $event, User $by): void;
}
