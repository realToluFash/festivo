<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use DateTimeImmutable;
use DateTimeZone;
use Psl\Math;
use Psl\Str;

/** The most Paddle may keep of a cancelled purchase: nothing until Legal records its written confirmation, and nothing without the proof (Legal #203240 on sc-202823). A UK yearly renewal's proof is its notice, verified as on time.
 *  @phpstan-import-type Purchase from CancellationBook
 *  @phpstan-import-type Sent from CancellationBook */
final readonly class RetainedShare
{
    private const int DAY = 86_400;

    /** @return array{cents: int, code: string, full: int, of: int} */
    public static function allowed(CancellationBook $book, Cancellation $case): array
    {
        $purchase = $book->purchases[$case->invoiceId];
        $sent = CancellationBook::sent($case);
        $refusal = match (true) {
            $book->isDueInFull($case) => 'earlier',
            !self::isCovered($purchase, $book->coverage) => 'notCovered',
            null === $sent => 'undated',
            $purchase['planChanged'] => 'planChanged',
            $purchase['renewal'] => $book->hasOwnWindow($purchase['invoiceId']) && $book->noticeOn($purchase['invoiceId'])->isOnTime() ? null : 'renewal',
            null === $case->record['proof'] => 'noProof',
            default => null,
        };

        if (null !== $refusal || null === $sent) {
            return ['cents' => 0, 'code' => $refusal ?? 'undated', 'full' => 0, 'of' => 0];
        }

        return ['code' => 'most', ...self::ceiling($book->payments[$case->invoiceId]['taken'], $purchase, $sent)];
    }

    /** @param Purchase $purchase */
    public static function isCovered(array $purchase, ?string $coverage): bool
    {
        return null !== $coverage && Str\slice($purchase['paidAt'], 0, 10) >= $coverage;
    }

    /** Each complete 24 hours from the start of the paid period to the message, over the period's calendar days without its end date, rounded down.
     * @param Purchase $purchase
     * @param Sent     $sent
     *
     *  @return array{cents: int, full: int, of: int} */
    private static function ceiling(int $taken, array $purchase, array $sent): array
    {
        if (null === $purchase['from'] || null === $purchase['to'] || null === $purchase['startsAt']) {
            return ['cents' => 0, 'full' => 0, 'of' => 0];
        }

        $utc = new DateTimeZone('UTC');
        $of = (int) (new DateTimeImmutable($purchase['from'], $utc)->diff(new DateTimeImmutable($purchase['to'], $utc))->days ?: 0);
        $start = !$purchase['renewal'] && $purchase['paidAt'] > $purchase['startsAt'] ? $purchase['paidAt'] : $purchase['startsAt'];
        $elapsed = new DateTimeImmutable(SentTime::instant($sent))->getTimestamp() - new DateTimeImmutable($start)->getTimestamp();
        $full = Math\minva($of, Math\maxva(0, Math\div($elapsed, self::DAY)));

        return ['cents' => $of <= 0 ? 0 : Math\div($taken * $full, $of), 'full' => $full, 'of' => $of];
    }
}
