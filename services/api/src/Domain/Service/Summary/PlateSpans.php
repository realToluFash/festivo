<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Entity\ServicePlate;
use DateTimeImmutable;

/**
 * A plate through the service: each step keeps what it changed as it stood before (sc-4029).
 *
 * @phpstan-import-type Snapshot from ServicePlate
 */
final readonly class PlateSpans
{
    /**
     * @param list<array{at: DateTimeImmutable, was: array<array-key, mixed>}> $found
     *
     * @return list<Span<PlateMoment>>
     */
    public static function of(array $found, ?ServicePlate $plate, DateTimeImmutable $ended): array
    {
        $spans = [];
        $from = null;

        if (null !== $plate) {
            $found[] = ['at' => null, 'was' => $plate->snapshot()];
        }

        foreach ($found as ['at' => $until, 'was' => $was]) {
            /** @var Snapshot $was */
            $moment = PlateMoment::of($was, $plate);

            if (null === $moment) {
                return [];
            }

            $from ??= new DateTimeImmutable($moment->steps[0]['at']);

            if ($from > $ended) {
                break;
            }

            if (null === $until || $until > $from) {
                $spans[] = new Span($from, null !== $until && $until > $ended ? null : $until, $moment);
            }

            if (null === $until || $until > $ended) {
                break;
            }

            $from = $until;
        }

        return $spans;
    }
}
