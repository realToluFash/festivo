<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use DateTimeImmutable;
use DateTimeZone;
use Psl\Math;

/** A contract's days are days in the organisation's time zone (sc-613), held as midnight UTC of that date, as a date column reads back. */
final class ContractCalendar
{
    public const int READ_ONLY_AFTER_DAYS = 30;
    public const int REMINDER_EVERY_DAYS = 7;
    public const int RENEWAL_NOTICE_DAYS = 30;

    public static function today(DateTimeImmutable $now, string $timezone): DateTimeImmutable
    {
        return self::day($now->setTimezone(new DateTimeZone($timezone))->format('Y-m-d'));
    }

    public static function day(string $date): DateTimeImmutable
    {
        return new DateTimeImmutable($date . 'T00:00:00', new DateTimeZone('UTC'));
    }

    /** Whole days from the first to the second; negative when the second is earlier. */
    public static function daysBetween(DateTimeImmutable $from, DateTimeImmutable $to): int
    {
        return Math\div($to->getTimestamp() - $from->getTimestamp(), 86_400);
    }

    /** The moment the day begins in the organisation's time zone, in UTC as every stored moment is. */
    public static function startOf(DateTimeImmutable $day, string $timezone): DateTimeImmutable
    {
        return new DateTimeImmutable($day->format('Y-m-d') . 'T00:00:00', new DateTimeZone($timezone))->setTimezone(new DateTimeZone('UTC'));
    }

    /** The last day before read-only: the due date plus 30 days. */
    public static function lastDayBeforeReadOnly(DateTimeImmutable $dueOn): DateTimeImmutable
    {
        return $dueOn->modify('+' . self::READ_ONLY_AFTER_DAYS . ' days');
    }
}
