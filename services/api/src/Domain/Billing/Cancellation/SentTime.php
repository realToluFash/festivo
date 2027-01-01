<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use DateTimeImmutable;
use DateTimeZone;

/** When a buyer sent a message, as the message shows it: a day, a time when one is known, and the zone both are read in.
 *  @phpstan-import-type Sent from CancellationBook */
final readonly class SentTime
{
    public const string INSTANT = 'Y-m-d\TH:i:s\Z';

    /** @param Sent $sent */
    public static function instant(array $sent): string
    {
        return self::utc(new DateTimeImmutable($sent['date'] . ' ' . ('' === $sent['time'] ? '00:00' : $sent['time']), new DateTimeZone($sent['zone'])));
    }

    public static function utc(DateTimeImmutable $at): string
    {
        return $at->setTimezone(new DateTimeZone('UTC'))->format(self::INSTANT);
    }

    /** A day with no time is before a moment only when the whole day is: its start is the rule for a share, not proof of the order.
     *  @param ?Sent $sent */
    public static function isBefore(?array $sent, string $instant): bool
    {
        if (null === $sent) {
            return false;
        }

        return '' === $sent['time']
            ? self::instant([...$sent, 'date' => self::addDays($sent['date'], 1)]) <= $instant
            : self::instant($sent) < $instant;
    }

    /** @param ?Sent $sent
     *  @param ?Sent $other */
    public static function isEarlier(?array $sent, ?array $other): bool
    {
        return null !== $other && self::isBefore($sent, self::instant($other));
    }

    public static function addDays(string $day, int $days): string
    {
        return new DateTimeImmutable($day, new DateTimeZone('UTC'))->modify(($days < 0 ? '' : '+') . $days . ' days')->format('Y-m-d');
    }

    public static function dayIn(string $instant, string $zone): string
    {
        return new DateTimeImmutable($instant)->setTimezone(new DateTimeZone($zone))->format('Y-m-d');
    }
}
