<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Model;

use App\Domain\Billing\Contract\ContractPrice;
use App\Enum\PaymentTerms;
use DateTimeImmutable;

/** A contract as staff entered it, once every check has passed. */
final readonly class ContractDetails
{
    /**
     * @param int          $price               for the term, in the minor unit
     * @param ?int         $discountBasisPoints hundredths of a percent
     * @param list<string> $billingContacts
     */
    public function __construct(
        public DateTimeImmutable $startsOn,
        public DateTimeImmutable $endsOn,
        public int $price,
        public ?int $discountBasisPoints,
        public ?string $discountReason,
        public PaymentTerms $paymentTerms,
        public ?string $purchaseOrder,
        public array $billingContacts,
        public string $reason,
    ) {
    }

    /** What the invoice charges before tax: the price less the discount, to the minor unit. */
    public function amount(): int
    {
        return ContractPrice::charged($this->price, $this->discountBasisPoints);
    }
}
