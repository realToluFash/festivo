<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits\Model;

/** What a pack's adjustments in force cover of its credits, and whether how far a refund and a reversal overlap is still unknown (sc-201663). */
final readonly class PackCoverage
{
    public function __construct(
        public int $credits,
        public bool $overlapUnclear,
    ) {
    }
}
