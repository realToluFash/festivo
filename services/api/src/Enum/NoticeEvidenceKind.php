<?php

declare(strict_types=1);

namespace App\Enum;

use Psl\Vec;

/** What written evidence shows of the cancellation notice a buyer was owed for one payment (sc-202823). */
enum NoticeEvidenceKind: string
{
    case OnTime = 'on_time';
    case Late = 'late';
    case LateUnknown = 'late_unknown';
    case Missing = 'missing';
    case LaterGiven = 'later_given';
    case LaterReported = 'later_reported';
    /** Only ever a correction. */
    case NotProven = 'not_proven';
    /** Only ever a correction. */
    case NoLater = 'no_later';

    public function isAboutLaterDay(): bool
    {
        return match ($this) {
            self::LaterGiven, self::LaterReported, self::NoLater => true,
            default => false,
        };
    }

    public function needsDay(): bool
    {
        return self::Late === $this || self::LaterGiven === $this;
    }

    /** @return list<self> what an entry may say when it corrects nothing */
    public static function first(): array
    {
        return Vec\filter(self::cases(), static fn (self $kind): bool => self::NotProven !== $kind && self::NoLater !== $kind);
    }

    /** @return list<self> an entry about the notice is never corrected into one about a later day, so no correction drops a day the buyer was given */
    public function corrections(): array
    {
        return Vec\filter(self::cases(), fn (self $kind): bool => $kind->isAboutLaterDay() === $this->isAboutLaterDay());
    }
}
