<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Billing\Credits\Model\PackCoverage;
use App\Domain\Billing\Credits\PackCover;
use App\Entity\CreditPackAdjustment;
use App\Enum\CreditPackAdjustmentAction;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Vec;

/** How many of a pack's 1,000 credits its adjustments cover, on a payment of 10,000 of which 2,000 is tax (sc-201663). */
final class PackCoverTest extends TestCase
{
    /** @return iterable<string, array{int, list<array{0: CreditPackAdjustmentAction, 1: int, 2?: bool, 3?: int, 4?: string}>, 2?: ?int, 3?: bool}> */
    public static function adjustments(): iterable
    {
        $refund = CreditPackAdjustmentAction::Refund;
        $chargeback = CreditPackAdjustmentAction::Chargeback;
        $warning = CreditPackAdjustmentAction::ChargebackWarning;
        $won = CreditPackAdjustmentAction::ChargebackReverse;

        yield 'none' => [0, []];
        yield 'a quarter' => [250, [[$refund, 2500]]];
        yield 'one of 12.55%, rounded down' => [125, [[$refund, 1255]]];
        yield 'two of 12.55%, rounded down once' => [251, [[$refund, 1255], [$refund, 1255]]];
        yield 'a refund and a full reversal count once' => [1000, [[$refund, 2500], [$chargeback, 10000]]];
        yield 'a refund and a reversal of the same quarter' => [250, [[$refund, 2500], [$chargeback, 2500]], null, true];
        yield 'a refund and a warning of the same quarter' => [250, [[$refund, 2500], [$warning, 2500]], null, true];
        yield 'a part reversal larger than the refund' => [500, [[$refund, 2500], [$chargeback, 5000]], null, true];
        yield 'the same quarter twice, confirmed as one' => [250, [[$refund, 2500], [$chargeback, 2500]], 2500];
        yield 'a part reversal beside a refund, confirmed separate' => [750, [[$refund, 2500], [$chargeback, 5000]], 7500];
        yield 'a part reversal beside a refund, confirmed to overlap in part' => [600, [[$refund, 2500], [$chargeback, 5000]], 6000];
        yield 'what a refund left, confirmed' => [1000, [[$refund, 2500], [$chargeback, 7500]], 10000];
        yield 'what a refund left, not confirmed' => [750, [[$refund, 2500], [$chargeback, 7500]], null, true];
        yield 'less returned than one of them' => [500, [[$refund, 2500], [$chargeback, 5000]], 2500, true];
        yield 'more returned than both' => [500, [[$refund, 2500], [$chargeback, 5000]], 10000, true];
        yield 'what a refund left, reinstated and read too early' => [250, [[$refund, 2500], [$chargeback, 7500], [$won, 7500]], 10000];
        yield 'a warning undone beside a chargeback and a refund confirmed separate' => [750, [[$refund, 2500], [$warning, 10000, true], [$chargeback, 5000]], 7500];
        yield 'the tax, then a separate reversal of half the price' => [500, [[$refund, 2000, false, 2000], [$chargeback, 4000, false, 0]], 6000];
        yield 'a warning and its chargeback are one dispute' => [500, [[$warning, 5000], [$chargeback, 5000]]];
        yield 'reinstated by an adjustment' => [0, [[$chargeback, 10000], [$won, 10000]]];
        yield 'reinstated by its status' => [0, [[$chargeback, 10000, true]]];
        yield 'reinstated, said both ways' => [0, [[$chargeback, 10000, true], [$won, 10000]]];
        yield 'reinstated before its reversal is heard' => [0, [[$won, 10000]]];
        yield 'reinstated, then reversed again' => [1000, [[$chargeback, 10000, true], [$won, 10000], [$chargeback, 10000]]];
        yield 'reinstated with a refund still standing' => [250, [[$refund, 2500], [$chargeback, 10000], [$won, 10000]]];
        yield 'the tax alone' => [0, [[$refund, 2000, false, 2000]]];
        yield 'the tax, then the rest' => [1000, [[$refund, 2000, false, 2000], [$refund, 8000, false, 0]]];
        yield 'another currency' => [0, [[$refund, 10000, false, 2000, 'USD']]];
    }

    /** @param list<array{0: CreditPackAdjustmentAction, 1: int, 2?: bool, 3?: int, 4?: string}> $adjustments */
    #[Test]
    #[DataProvider('adjustments')]
    public function theShareOfThePriceReturnedCoversThatShareOfTheCredits(int $covered, array $adjustments, ?int $returned = null, bool $unclear = false): void
    {
        self::assertEquals(new PackCoverage($covered, $unclear), PackCover::of(1000, Vec\map($adjustments, static fn (array $one): CreditPackAdjustment => new CreditPackAdjustment(
            'adj',
            'txn',
            $one[0],
            $one[2] ?? false,
            $one[4] ?? 'GBP',
            $one[1],
            $one[3] ?? 0,
            'GBP',
            10000,
            2000,
            new DateTimeImmutable('2027-01-31T09:00:00Z'),
            $returned,
            null === $returned ? null : 2000,
        ))));
    }
}
