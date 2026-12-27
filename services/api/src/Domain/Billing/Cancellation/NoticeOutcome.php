<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use App\Enum\NoticeEvidenceKind as Kind;
use Psl\Iter;
use Psl\Vec;

/** Which entry settles how the buyer's notice came, for Support's case and the plan card alike (Legal on sc-134204). */
final readonly class NoticeOutcome
{
    /** @template T of array{kind: Kind, on: ?string, ...}
     *
     * @param list<T> $standing the entries on one payment that no later one corrects, newest first
     *
     *  @return ?T the last receipt of a late notice, else one missing or not proven, else one on time */
    public static function of(array $standing): ?array
    {
        $late = Vec\filter($standing, static fn (array $entry): bool => Kind::Late === $entry['kind']);

        return Iter\last(Vec\sort_by($late, static fn (array $entry): string => $entry['on'] ?? ''))
            ?? Iter\first(Vec\filter($standing, static fn (array $entry): bool => Iter\contains([Kind::LateUnknown, Kind::Missing, Kind::NotProven], $entry['kind'])))
            ?? Iter\first(Vec\filter($standing, static fn (array $entry): bool => Kind::OnTime === $entry['kind']));
    }
}
