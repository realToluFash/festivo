<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits\Model;

use App\Enum\CreditLedgerKind;

final readonly class LedgerLine
{
    public function __construct(
        public CreditLedgerKind $kind,
        public int $credits,
        public string $reference,
        /** When the month of included credits it names ends, as a sortable UTC time; null for a line that names none. */
        public ?string $monthEnds = null,
    ) {
    }
}
