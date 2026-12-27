<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Entity\BudgetLine;
use App\Enum\CostBasis;
use Psl\Math;

/** One cost of an earlier event and what it came to (sc-96): the paid figure exists only where the event is concluded and its quote covers it alone, and otherwise `fallback` says why it stays at its planned rate. */
final readonly class LineActual
{
    public const string NOT_OVER = 'not_over';

    public const string STAFF_TIME = 'staff_time';

    public const string FROM_MENU = 'from_menu';

    public const string NO_QUOTE = 'no_quote';

    public const string SHARED_QUOTE = 'shared_quote';

    public const string NEVER_PRICED = 'never_priced';

    public const string NOTHING_PAID = 'nothing_paid';

    public const string NO_QUANTITY = 'no_quantity';

    public function __construct(
        public BudgetLine $line,
        public int $quantity,
        public ?int $paidMinor,
        public ?string $fallback,
    ) {
    }

    /** What the line was planned at, at the quantity it resolved to: an amount line's amount, a rate times its count. */
    public function plannedMinor(): int
    {
        $price = $this->line->getPriceMinor() ?? 0;

        return CostBasis::Fixed === $this->line->getBasis() ? $price : $price * $this->quantity;
    }

    /** What was paid against its quote over its quantity, or the amount paid on an amount line; null when no actual rate exists. */
    public function actualRateMinor(): ?int
    {
        if (null !== $this->fallback || null === $this->paidMinor) {
            return null;
        }

        return CostBasis::Fixed === $this->line->getBasis() ? $this->paidMinor : (int) Math\round($this->paidMinor / $this->quantity);
    }
}
