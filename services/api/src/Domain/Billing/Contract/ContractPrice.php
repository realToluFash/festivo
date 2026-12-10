<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use Psl\Math;

/** What the customer pays for a term before tax: the price less the negotiated discount, to the minor unit. The discount itself is shown only to staff (sc-613). */
final class ContractPrice
{
    /** @param ?int $discountBasisPoints hundredths of a percent */
    public static function charged(int $price, ?int $discountBasisPoints): int
    {
        return null === $discountBasisPoints ? $price : (int) Math\round($price * (10_000 - $discountBasisPoints) / 10_000);
    }
}
