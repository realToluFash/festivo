<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Event\Assistant\EventMapper;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Enum\EventType;
use DateTimeImmutable;
use DateTimeZone;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Vec;

/** What the assistant's model is told about an event, and nothing past it (sc-79). */
final class EventMapperTest extends TestCase
{
    #[Test]
    public function itAnswersTheElevenFieldsAndNoOther(): void
    {
        $event = self::event();
        $event->setHosts(['Ada Obi', 'Tunde Bello']);
        $event->setArrivalNote('Gate B, ask for Kemi');
        $event->setVenue('Eko Hotel', 'Plot 1415 Adetokunbo Ademola St, Lagos', 'Plot 1415 Adetokunbo Ademola St', 'Victoria Island', 'Lagos', 'Lagos', '101241', 'NG', 6.42, 3.42);

        self::assertSame(
            ['name', 'type', 'status', 'startsAt', 'endsAt', 'timeZone', 'currency', 'venueName', 'venueCity', 'venueCountryCode', 'replyBy'],
            Vec\keys(new EventMapper()->map($event)),
        );
    }

    #[Test]
    public function itWritesTimesWithTheEventsOffsetAndItsZoneByName(): void
    {
        $mapped = new EventMapper()->map(self::event());

        self::assertSame('2027-03-06T14:00:00+01:00', $mapped['startsAt']);
        self::assertSame('2027-03-06T22:00:00+01:00', $mapped['endsAt']);
        self::assertSame('Africa/Lagos', $mapped['timeZone']);
    }

    #[Test]
    public function whatTheEventDoesNotHaveIsNull(): void
    {
        $mapped = new EventMapper()->map(self::event());

        self::assertSame([null, null, null, null], [$mapped['venueName'], $mapped['venueCity'], $mapped['venueCountryCode'], $mapped['replyBy']]);
    }

    #[Test]
    public function theDayRepliesAreDueIsADate(): void
    {
        $event = self::event();
        $event->setReplyBy(new DateTimeImmutable('2027-02-20'));

        self::assertSame('2027-02-20', new EventMapper()->map($event)['replyBy']);
    }

    private static function event(): Event
    {
        $lagos = new DateTimeZone('Africa/Lagos');

        return new Event(new Organisation('Ìrè Events', 'NG', 'NGN', 'Africa/Lagos', 'hello@ire.events', 'en'), 'Ada’s Wedding', EventType::Wedding, new DateTimeImmutable('2027-03-06 14:00:00', $lagos), new DateTimeImmutable('2027-03-06 22:00:00', $lagos), 'NGN');
    }
}
