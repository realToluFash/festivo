<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Trigger;
use App\Entity\Event;
use App\Enum\AnswerDue;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Dict;
use Psl\Vec;

/** A day whose 10:00 has passed is never planned, so a late publish skips it rather than sending it late (pm, 28 Nov). */
final readonly class AnswerReminderDates
{
    public const string AT = '10:00';

    public const int NOT_SURE_DAYS_BEFORE_START = 14;

    /**
     * @param array<string, string> $picksClose by course id, the day its picks close, in the event's zone
     *
     * @return list<array{day: string, dues: list<AnswerDue>, rules: list<string>}> by day, with every rule that plans it, each named for what a moved date keeps: the course, not its date
     */
    public static function ahead(Event $event, array $picksClose, DateTimeImmutable $now): array
    {
        $replyBy = $event->getReplyBy()?->format('Y-m-d');
        $planned = [];

        if (null !== $replyBy) {
            foreach ([7, 1] as $before) {
                $planned[] = [self::shifted($replyBy, -$before), AnswerDue::Reply, 'reply-by-' . $before];
                $planned[] = [self::shifted($replyBy, -$before), AnswerDue::Names, 'reply-by-' . $before];
            }

            $planned[] = [self::shifted($replyBy, -3), AnswerDue::NotSure, 'reply-by-3'];
        } else {
            $planned[] = [self::askDay($event), AnswerDue::NotSure, 'start-' . self::NOT_SURE_DAYS_BEFORE_START];
        }

        foreach ($picksClose as $course => $close) {
            foreach ([7, 1] as $before) {
                $planned[] = [self::shifted($close, -$before), AnswerDue::Meals, 'picks-close-' . $course . '-' . $before];
            }
        }

        $byDay = Dict\group_by(
            Vec\filter($planned, static fn (array $one): bool => self::isAhead($event, $one[0], $now)),
            static fn (array $one): string => $one[0],
        );

        return Vec\map(
            Vec\sort(Vec\keys($byDay)),
            static fn (string $day): array => ['day' => $day, 'dues' => AnswerDue::ordered(Vec\map($byDay[$day], static fn (array $one): AnswerDue => $one[1])), 'rules' => Vec\unique(Vec\map($byDay[$day], static fn (array $one): string => $one[2]))],
        );
    }

    /**
     * Only with no reply-by date, no picks close, and the Not sure yet ask's day passed: never from what guests have answered (pm, 28 Nov).
     *
     * @param array<string, string> $picksClose
     */
    public static function unavailable(Event $event, array $picksClose, DateTimeImmutable $now): bool
    {
        return null === $event->getReplyBy() && [] === $picksClose && !self::isAhead($event, self::askDay($event), $now);
    }

    public static function trigger(string $day): Trigger
    {
        return Trigger::relativeTo($day, 'PT0S', self::AT);
    }

    public static function isAhead(Event $event, string $day, DateTimeImmutable $now): bool
    {
        $at = self::trigger($day)->dueAt(EventTimes::of($event));

        return $at > $now && $at < $event->getStartsAt();
    }

    private static function askDay(Event $event): string
    {
        return self::shifted($event->getStartsAt()->setTimezone(new DateTimeZone($event->getTimeZone()))->format('Y-m-d'), -self::NOT_SURE_DAYS_BEFORE_START);
    }

    private static function shifted(string $day, int $by): string
    {
        return new DateTimeImmutable($day)->modify(($by < 0 ? '' : '+') . $by . ' days')->format('Y-m-d');
    }
}
