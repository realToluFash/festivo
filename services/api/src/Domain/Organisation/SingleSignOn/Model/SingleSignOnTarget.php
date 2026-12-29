<?php

declare(strict_types=1);

namespace App\Domain\Organisation\SingleSignOn\Model;

/** Whose single sign-on an address is at (sc-610). */
final readonly class SingleSignOnTarget
{
    public function __construct(
        public string $organisation,
        public string $provider,
    ) {
    }
}
