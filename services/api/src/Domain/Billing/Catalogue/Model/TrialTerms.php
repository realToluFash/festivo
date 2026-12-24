<?php

declare(strict_types=1);

namespace App\Domain\Billing\Catalogue\Model;

/** The trial of a plan staff may give an organisation, never self-serve (sc-147457). */
final readonly class TrialTerms
{
    /**
     * @param int<1, max> $days            from the moment staff start it
     * @param int<1, max> $perOrganisation trials an organisation may ever have
     * @param int<0, max> $extensions      times one trial may be extended
     * @param int<1, max> $extensionDays   the most days one extension adds
     */
    public function __construct(
        public int $days,
        public int $perOrganisation,
        public int $extensions,
        public int $extensionDays,
    ) {
    }
}
