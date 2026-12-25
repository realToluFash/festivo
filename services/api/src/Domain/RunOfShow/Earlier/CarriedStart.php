<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Earlier;

use App\Domain\Event\LocalTimeResolver;
use App\Entity\Event;
use DateTimeImmutable;
use DateTimeZone;

final class CarriedStart
{
    /**
     * As far from the new event's start as it was from the old one's, read on each event's own clock as Duplicate reads a length (sc-3593).
     *
     * @param DateTimeImmutable $wallClock the item's start as the old event's clock reads it
     */
    public static function on(Event $into, Event $source, DateTimeImmutable $wallClock): DateTimeImmutable
    {
        $offset = self::wall($wallClock)->getTimestamp() - self::wall($source->getStartsAt())->getTimestamp();
        $start = self::wall($into->getStartsAt());
        $carried = $start->setTimestamp($start->getTimestamp() + $offset);

        return self::wall(LocalTimeResolver::resolve($carried, new DateTimeZone($into->getTimeZone())));
    }

    private static function wall(DateTimeImmutable $at): DateTimeImmutable
    {
        return new DateTimeImmutable($at->format('Y-m-d H:i:s'), new DateTimeZone('UTC'));
    }
}
