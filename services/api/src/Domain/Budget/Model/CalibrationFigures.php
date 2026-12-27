<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

/**
 * Calibration in one currency (sc-96): nothing is ever added across currencies.
 *
 * @phpstan-type Learned array{category: \App\Enum\CostCategory, plannedMinor: int, actualMinor: int, events: int}
 * @phpstan-type VendorPaid array{vendor: \App\Entity\Vendor, paid: array<string, int>, events: int}
 */
final readonly class CalibrationFigures
{
    /**
     * @param list<Learned>    $categories in sc-82's order
     * @param list<VendorPaid> $vendors    placed in the first section they were paid in, each with every currency they were paid in
     */
    public function __construct(
        public string $currency,
        public array $categories,
        public array $vendors,
    ) {
    }
}
