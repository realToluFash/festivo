<?php

declare(strict_types=1);

namespace App\Domain\Guest;

use App\Domain\Guest\Headcount\HeadcountCalculator;
use App\Domain\Guest\Http\GuestSerialiser;
use App\Domain\Seating\Numbers\SeatingNumbersPublisher;
use App\Entity\Event;
use App\Enum\RealtimeTopic;
use App\Realtime\RealtimePublisher;
use Closure;

/** After any change to an event's list: the whole list without contacts (sc-1468), or for an import only that it changed, then its headcount (sc-99) and the room's numbers (sc-103, Coming and Without a seat move with the list), to guests.read holders on that event alone; and a nudge to the seating notes book, whose names and access needs come from the list (sc-4010). */
final readonly class GuestListPublisher
{
    public function __construct(
        private RealtimePublisher $realtimePublisher,
        private GuestSerialiser $guestSerialiser,
        private HeadcountCalculator $headcountCalculator,
        private SeatingNumbersPublisher $seatingNumbersPublisher,
    ) {
    }

    public function publish(Event $event): void
    {
        $this->send($event, fn (): array => $this->guestSerialiser->list($event, contacts: false));
    }

    /** As publish, the list a nudge like the notes book's: for a change as large as an import, whose whole list would not fit in the request beside it (sc-127076). Every open list reads itself again. */
    public function publishChanged(Event $event): void
    {
        $this->send($event, static fn (): array => ['guests' => 'changed']);
    }

    /** @param Closure(): array<string, mixed> $guests */
    private function send(Event $event, Closure $guests): void
    {
        $id = $event->getId()->toRfc4122();
        $this->seatingNumbersPublisher->publish($event);
        $this->realtimePublisher->publish(RealtimeTopic::EventSeatingNotes, $id, ['notes' => 'changed']);
        $this->realtimePublisher->publish(RealtimeTopic::EventGuests, $id, $guests());
        $this->realtimePublisher->publish(RealtimeTopic::EventHeadcount, $id, ['headcount' => $this->headcountCalculator->forEvent($event)]);
    }
}
