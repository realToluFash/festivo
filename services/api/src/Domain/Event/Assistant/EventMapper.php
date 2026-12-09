<?php

declare(strict_types=1);

namespace App\Domain\Event\Assistant;

use App\Domain\Event\Model\ReplyDeadline;
use App\Entity\Event;

/** The event as the assistant's model sees it: no hosts, no arrival note, no address lines, no guest and no person (sc-79). */
final readonly class EventMapper
{
    /** @return array{name: string, type: string, status: string, startsAt: string, endsAt: string, timeZone: string, currency: string, venueName: ?string, venueCity: ?string, venueCountryCode: ?string, replyBy: ?string} */
    public function map(Event $event): array
    {
        return [
            'name' => $event->getName(),
            'type' => $event->getType()->value,
            'status' => $event->getStatus()->value,
            'startsAt' => $event->getStartsAt()->format(\DATE_ATOM),
            'endsAt' => $event->getEndsAt()->format(\DATE_ATOM),
            'timeZone' => $event->getTimeZone(),
            'currency' => $event->getCurrency(),
            'venueName' => $event->getVenueName(),
            'venueCity' => $event->getVenueCity(),
            'venueCountryCode' => $event->getVenueCountryCode(),
            'replyBy' => ReplyDeadline::of($event)?->day,
        ];
    }
}
