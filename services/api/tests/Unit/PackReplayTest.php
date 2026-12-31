<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Billing\Credits\Model\LedgerLine;
use App\Domain\Billing\Credits\PackReplay;
use App\Enum\CreditLedgerKind;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

/** Which pack a used credit came from (sc-201663): included first, then the oldest pack. */
final class PackReplayTest extends TestCase
{
    #[Test]
    public function useTakesIncludedCreditsFirstThenTheOldestPackThenWhatSupportGave(): void
    {
        $lines = [
            self::line(CreditLedgerKind::Granted, 40, 'opening/a'),
            self::line(CreditLedgerKind::Included, 50, 'included/late', '2027-03-15 00:00:00'),
            self::line(CreditLedgerKind::Included, 50, 'included/soon', '2027-03-01 00:00:00'),
            self::line(CreditLedgerKind::Bought, 1000, 'bought/txn_1'),
            self::line(CreditLedgerKind::Bought, 1000, 'bought/txn_2'),
            self::line(CreditLedgerKind::Used, -70, 'usage/1'),
            self::line(CreditLedgerKind::Lapsed, 0, 'lapsed/soon', '2027-03-01 00:00:00'),
            self::line(CreditLedgerKind::Lapsed, -30, 'lapsed/late', '2027-03-15 00:00:00'),
            self::line(CreditLedgerKind::Used, -1200, 'usage/2'),
        ];

        self::assertSame([0, 800], [PackReplay::pack('txn_1', $lines, 0)->unspent, PackReplay::pack('txn_2', $lines, 0)->unspent]);
        self::assertSame(700, PackReplay::pack('txn_2', $lines, 100)->unspent, 'what a message handed over holds is spoken for');
        self::assertSame(0, PackReplay::pack('txn_2', [...$lines, self::line(CreditLedgerKind::Used, -830, 'usage/3')], 0)->unspent);
    }

    #[Test]
    public function aPacksOwnDebitsAndRestorationsMoveItAlone(): void
    {
        $lines = [
            self::line(CreditLedgerKind::Bought, 1000, 'bought/txn_1'),
            self::line(CreditLedgerKind::Bought, 1000, 'bought/txn_2'),
            self::line(CreditLedgerKind::Used, -900, 'usage/1'),
            self::line(CreditLedgerKind::Reversed, -100, 'pack/txn_1/adj_1'),
            self::line(CreditLedgerKind::Used, -10, 'usage/2'),
            self::line(CreditLedgerKind::Restored, 100, 'pack/txn_1/adj_2'),
        ];

        self::assertSame([100, 990], [PackReplay::pack('txn_1', $lines, 0)->unspent, PackReplay::pack('txn_2', $lines, 0)->unspent]);
    }

    #[Test]
    public function aClosedAccountsUnspentPackIsCarriedAndAMonthThatMovesInIsStillIncluded(): void
    {
        $lines = [
            self::line(CreditLedgerKind::Bought, 1000, 'bought/txn_1'),
            self::line(CreditLedgerKind::Moved, 30, 'month/m/1/in', '2027-03-01 00:00:00'),
            self::line(CreditLedgerKind::Used, -130, 'usage/1'),
            self::line(CreditLedgerKind::Moved, -900, 'closed/a/out'),
        ];
        $pack = PackReplay::pack('txn_1', $lines, 0);

        self::assertSame([0, 900], [$pack->unspent, $pack->carried]);
    }

    #[Test]
    public function aLapseBeyondWhatTheMonthHasLeftFallsOnWhatPaidInItsPlace(): void
    {
        $lines = [
            self::line(CreditLedgerKind::Included, 4, 'included/m', '2027-03-01 00:00:00'),
            self::line(CreditLedgerKind::Bought, 1000, 'bought/txn_1'),
            self::line(CreditLedgerKind::Used, -4, 'usage/1'),
            self::line(CreditLedgerKind::Lapsed, -4, 'lapsed/m/1', '2027-03-01 00:00:00'),
        ];

        self::assertSame(996, PackReplay::pack('txn_1', $lines, 0)->unspent);
    }

    private static function line(CreditLedgerKind $kind, int $credits, string $reference, ?string $ends = null): LedgerLine
    {
        return new LedgerLine($kind, $credits, $reference, $ends);
    }
}
