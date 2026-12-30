<?php

declare(strict_types=1);

namespace App\Domain\Event\Interfaces;

use App\Entity\Event;
use App\Entity\User;
use DateTimeImmutable;
use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;

/** Told inside the deletion's transaction, before it is flushed: the enquiry the event was made from (sc-31232). */
#[AutoconfigureTag(self::TAG)]
interface EventDeletedInterface
{
    public const string TAG = 'app.event_deleted';

    public function deleted(Event $event, User $by, DateTimeImmutable $at): void;
}
