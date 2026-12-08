<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link\Text;

use App\Domain\Messaging\Sms\SmsQuietHours;
use App\Domain\Messaging\Sms\SmsRecipientZoneResolver;
use App\Domain\Staff\ShiftClock;
use App\Entity\StaffMember;
use App\Entity\StaffShift;
use App\Enum\EventPhase;
use App\Repository\StaffShiftRepository;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Iter;

/** sc-3946's quiet hours for a person's own link by text (sc-77904): it waits for 09:00 their time, except while the event is Happening now, and when one of their shifts starts before that 09:00, since a link arriving after its shift began is no use to them. */
final readonly class StaffTextNight
{
    public function __construct(
        private StaffShiftRepository $staffShiftRepository,
    ) {
    }

    /** @return ?DateTimeImmutable when a text due now may go, or null for at once */
    public function releaseAt(StaffMember $entry, string $number, DateTimeImmutable $now): ?DateTimeImmutable
    {
        $event = $entry->getEvent();

        if (EventPhase::HappeningNow === EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now)) {
            return null;
        }

        $release = SmsQuietHours::releaseAt($now, SmsRecipientZoneResolver::resolve($number, new DateTimeZone($event->getTimeZone()), $now));

        if (null === $release) {
            return null;
        }

        $sooner = Iter\any(
            $this->staffShiftRepository->findOfPerson($entry),
            static fn (StaffShift $shift): bool => ShiftClock::instant($shift->getStartsAt(), $event) < $release && ShiftClock::instant($shift->getEndsAt(), $event) > $now,
        );

        return $sooner ? null : $release;
    }

    /** The release as a time of day in the zone it waits for, which the row and the result say as "until {time}, their time": for a number in several zones, the westernmost, where the release is 09:00 (sc-77904, 'Decided, 8 Dec'). */
    public static function theirTime(DateTimeImmutable $release, string $number, string $eventZone): string
    {
        $zones = SmsRecipientZoneResolver::resolve($number, new DateTimeZone($eventZone), $release);
        $westernmost = Iter\reduce($zones, static fn (DateTimeZone $west, DateTimeZone $zone): DateTimeZone => $zone->getOffset($release) < $west->getOffset($release) ? $zone : $west, $zones[0]);

        return $release->setTimezone($westernmost)->format('H:i');
    }
}
