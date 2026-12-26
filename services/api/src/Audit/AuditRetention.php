<?php

declare(strict_types=1);

namespace App\Audit;

use DateInterval;
use DateTimeImmutable;
use DateTimeZone;

/** What the log shows (sc-611) and what stays stored (sc-206776) end at the same instant. */
final readonly class AuditRetention
{
    private const string KEPT_FOR = 'P365D';

    /** An entry recorded at the cutoff is kept. In UTC, where every day is 24 hours. */
    public static function cutoff(DateTimeImmutable $at): DateTimeImmutable
    {
        return $at->setTimezone(new DateTimeZone('UTC'))->sub(new DateInterval(self::KEPT_FOR));
    }
}
