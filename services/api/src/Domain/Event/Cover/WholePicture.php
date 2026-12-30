<?php

declare(strict_types=1);

namespace App\Domain\Event\Cover;

use App\Entity\Event;
use App\Entity\EventCover;
use DateTimeZone;
use Psl\Math;

/** Whether a cover holds more than its 16:9 frame shows, and whether the event has moved on since it was saved (sc-203585). */
final class WholePicture
{
    /** packages/domain's coverOpensWhole. Up to and including 1% off 16:9 is 16:9; whole numbers, since dividing puts 1616 × 900 past its exact 1%. */
    public static function opens(int $width, int $height): bool
    {
        $frame = 16 * $height;

        return Math\abs(9 * $width - $frame) * 100 > $frame;
    }

    public static function isOffered(EventCover $cover): bool
    {
        $width = $cover->getWidth();
        $height = $cover->getHeight();

        return null !== $width && null !== $height && self::opens($width, $height);
    }

    public static function isOutOfDate(EventCover $cover): bool
    {
        $startsAt = $cover->getSavedStartsAt();
        $endsAt = $cover->getSavedEndsAt();

        if (null === $startsAt || null === $endsAt) {
            return false;
        }

        $event = $cover->getEvent();

        return $startsAt->getTimestamp() !== $event->getStartsAt()->getTimestamp()
            || $endsAt->getTimestamp() !== $event->getEndsAt()->getTimestamp()
            || $cover->getSavedVenueName() !== $event->getVenueName()
            || $cover->getSavedVenueAddress() !== $event->getVenueAddress();
    }

    public static function keepDetails(EventCover $cover, Event $event): void
    {
        $utc = new DateTimeZone('UTC');

        $cover->setSavedDetails(
            $event->getStartsAt()->setTimezone($utc),
            $event->getEndsAt()->setTimezone($utc),
            $event->getVenueName(),
            $event->getVenueAddress(),
        );
    }
}
