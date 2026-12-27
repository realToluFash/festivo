<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits\Model;

final readonly class PackBalance
{
    public function __construct(
        public int $unspent,
        /** Unspent when its account closed, and carried to another with the rest of the balance. */
        public int $carried,
    ) {
    }
}
