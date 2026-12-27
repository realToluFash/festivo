<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Entity\Payer;
use BcMath\Number;
use Psl\Vec;

/** A payer's share: the sum of their parts, and what has been paid against it. */
final class PayerShare
{
    /** @var list<SplitPiece> */
    public array $covers = [];

    public Number $confirmedMinor;

    public Number $potentialMinor;

    public Number $paidMinor;

    public function __construct(
        public readonly Payer $payer,
    ) {
        $this->confirmedMinor = new Number(0);
        $this->potentialMinor = new Number(0);
        $this->paidMinor = new Number(0);
    }

    public function excludesStaffPay(): bool
    {
        return LineCost::excludesStaffPay($this->costs());
    }

    public function counts(): bool
    {
        return LineCost::counts($this->costs());
    }

    /** @return list<LineCost> */
    private function costs(): array
    {
        return Vec\map($this->covers, static fn (SplitPiece $piece): LineCost => $piece->line->cost);
    }
}
