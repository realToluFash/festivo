<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use DateTimeImmutable;
use Psl\Iter;
use Psl\Math;
use Psl\Type;
use Psl\Vec;

/** Waits in seconds (sc-4029): rounding to minutes is the reader's. */
final readonly class Waits
{
    /** @param list<float> $waits the mean of the two middle ones when there is an even number */
    public static function median(array $waits): ?float
    {
        if ([] === $waits) {
            return null;
        }

        $sorted = Vec\sort($waits);
        $count = Iter\count($sorted);
        $middle = Math\div($count, 2);

        return 1 === $count % 2 ? $sorted[$middle] : ($sorted[$middle - 1] + $sorted[$middle]) / 2;
    }

    public static function between(DateTimeImmutable $from, DateTimeImmutable $until): float
    {
        return Type\float()->coerce($until->format('U.u')) - Type\float()->coerce($from->format('U.u'));
    }

    /** @param list<float> $waits */
    public static function longest(array $waits): ?float
    {
        return Math\max($waits);
    }
}
