<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Messaging\Model\EventTimes;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\AskAgain;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Iter;
use Psl\Vec;

/** When a Not sure yet guest may be asked again (sc-1363): each day in the event's zone, today by our clock and never the device's. */
final readonly class AskAgainDates
{
    public const string WEEK = 'week';

    public const string TWO_WEEKS = 'twoWeeks';

    public const string WEEK_BEFORE = 'weekBefore';

    public const string BEFORE_CLOSE = 'beforeClose';

    public const string NEVER = 'never';

    public const int DAYS_BEFORE_START = 3;

    /** Reply by bounds the ask unless a host let this guest change their reply (sc-3780). */
    public static function replyBy(Guest $guest): ?string
    {
        return null === $guest->getRepliesReopenedAt() ? $guest->getEvent()->getReplyBy()?->format('Y-m-d') : null;
    }

    public static function today(Event $event, DateTimeImmutable $now): string
    {
        return $now->setTimezone(new DateTimeZone($event->getTimeZone()))->format('Y-m-d');
    }

    /**
     * Tomorrow or later, at least three days before the start, and on or before Reply by when it applies; Don't ask me again only beside a date.
     *
     * @return list<array{key: string, on: ?string}> in the page's order
     */
    public static function offer(Guest $guest, DateTimeImmutable $now): array
    {
        $event = $guest->getEvent();
        $today = self::today($event, $now);
        $replyBy = self::replyBy($guest);
        $start = self::startDay($event);
        $days = [
            self::WEEK => self::shifted($today, 7),
            self::TWO_WEEKS => self::shifted($today, 14),
            ...null === $replyBy ? [self::WEEK_BEFORE => self::shifted($start, -7)] : [self::BEFORE_CLOSE => self::shifted($replyBy, -3)],
        ];
        $offered = [];

        foreach ($days as $key => $day) {
            if ($day > $today && self::fits($day, $start, $replyBy)) {
                $offered[] = ['key' => $key, 'on' => $day];
            }
        }

        return [] === $offered ? [] : [...$offered, ['key' => self::NEVER, 'on' => null]];
    }

    /** @return ?array{key: string, on: ?string} the option offered now under that key */
    public static function offered(Guest $guest, string $key, DateTimeImmutable $now): ?array
    {
        return Iter\first(Vec\filter(self::offer($guest, $now), static fn (array $one): bool => $one['key'] === $key));
    }

    /** Whether a saved day still fits the event's start and Reply by, as they are now. */
    public static function stillFits(Guest $guest, string $day): bool
    {
        return self::fits($day, self::startDay($guest->getEvent()), self::replyBy($guest));
    }

    /** A saved day is asked at 10:00 in the event's zone, as sc-3974's are: from then the guest's page shows neither the question nor the saved line, whether it went or still waits. */
    public static function asked(Guest $guest, DateTimeImmutable $now): bool
    {
        $on = $guest->getAskAgainOn();

        return AskAgain::On === $guest->getAskAgain() && null !== $on && self::hasCome($guest->getEvent(), $on->format('Y-m-d'), $now);
    }

    public static function hasCome(Event $event, string $day, DateTimeImmutable $now): bool
    {
        return AnswerReminderDates::trigger($day)->dueAt(EventTimes::of($event)) <= $now;
    }

    private static function fits(string $day, string $start, ?string $replyBy): bool
    {
        return $day <= self::shifted($start, -self::DAYS_BEFORE_START) && (null === $replyBy || $day <= $replyBy);
    }

    private static function startDay(Event $event): string
    {
        return $event->getStartsAt()->setTimezone(new DateTimeZone($event->getTimeZone()))->format('Y-m-d');
    }

    private static function shifted(string $day, int $by): string
    {
        return new DateTimeImmutable($day)->modify(($by < 0 ? '' : '+') . $by . ' days')->format('Y-m-d');
    }
}
