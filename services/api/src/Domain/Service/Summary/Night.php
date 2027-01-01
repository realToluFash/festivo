<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Domain\Service\Model\ServingTable;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestRequest;
use App\Entity\ServiceItem;
use App\Entity\ServiceTray;
use DateTimeImmutable;
use DateTimeZone;

/** What an event's service left to read back (sc-4029). */
final readonly class Night
{
    /**
     * @param list<ServiceItem>                $items
     * @param array<string, DateTimeImmutable> $fired    by course id
     * @param list<ServingTable>               $tables
     * @param list<ServiceTray>                $trays
     * @param list<GuestRequest>               $requests
     * @param array<string, Guest>             $here     the guests who arrived, by id
     * @param list<PlateMoment>                $orders   theirs
     */
    public function __construct(
        public Event $event,
        public DateTimeImmutable $started,
        public DateTimeImmutable $ended,
        public ServiceReplay $replay,
        public MenuItems $menu,
        public array $items,
        public array $fired,
        public array $tables,
        public array $trays,
        public array $requests,
        public array $here,
        public array $orders,
    ) {
    }

    public function time(DateTimeImmutable $at): string
    {
        return $at->setTimezone(new DateTimeZone($this->event->getTimeZone()))->format(\DATE_ATOM);
    }
}
