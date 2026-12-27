<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Earlier;

use App\Entity\Event;
use App\Entity\ScheduleItem;
use Psl\Math;

final class RecordedLength
{
    private const int MINUTE = 60;

    /** Null where the presses cannot be trusted: one made before the event is saved as the event's own start, so a start at that moment may be earlier than it reads. */
    public static function minutes(ScheduleItem $item, Event $event): ?int
    {
        $started = $item->getStartedAt();
        $ended = $item->getEndedAt();

        if (null === $started || null === $ended || $item->isSkipped() || $started <= $event->getStartsAt()) {
            return null;
        }

        $seconds = $ended->getTimestamp() - $started->getTimestamp();

        return $seconds < self::MINUTE || $seconds > ScheduleItem::LENGTH_MAXIMUM * self::MINUTE ? null : (int) Math\ceil($seconds / self::MINUTE);
    }
}
