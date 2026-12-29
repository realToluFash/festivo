<?php

declare(strict_types=1);

namespace App\Domain\Budget\Share;

use App\Domain\Budget\BudgetMargin;
use App\Domain\Budget\BudgetRange;
use App\Domain\Budget\Model\ClientBudget;
use App\Domain\Budget\Model\LineCharge;
use App\Domain\Budget\Model\LineCost;
use App\Domain\Budget\PayerShares;
use App\Entity\BudgetMarkup;
use App\Enum\ChargeSource;
use BcMath\Number;
use Psl\Iter;
use Psl\Vec;

/**
 * The only budget a share is built from (sc-94): every line at its client price, so no cost behind a client price can reach the page by construction, rather than by a field somebody remembers to leave out (sc-92).
 */
final readonly class ClientPricer
{
    /** @param list<BudgetMarkup> $markups */
    public static function of(BudgetRange $cost, array $markups): ClientBudget
    {
        $charges = BudgetMargin::of($cost, $markups)->lines;
        $lines = Vec\map($charges, static fn (LineCharge $charge): LineCost => new LineCost(
            $charge->cost->line,
            $charge->cost->quantity,
            $charge->figures->clientConfirmedMinor,
            $charge->figures->clientPotentialMinor,
            $charge->cost->erased,
        ));

        return new ClientBudget(
            new BudgetRange(
                PayerShares::sum(Vec\map($lines, static fn (LineCost $line): Number => $line->confirmedMinor)),
                PayerShares::sum(Vec\map($lines, static fn (LineCost $line): Number => $line->potentialMinor)),
                $cost->confirmedHeads,
                $cost->potentialHeads,
                $cost->notPriced,
                $lines,
            ),
            Iter\any($charges, static fn (LineCharge $charge): bool => ChargeSource::Price === $charge->source || 0 !== ($charge->markupTenths ?? 0)),
        );
    }
}
