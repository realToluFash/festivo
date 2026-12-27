<?php

declare(strict_types=1);

namespace App\Tests\Unit\Billing;

use App\Domain\Billing\CoolingOff\CoolingOffDeadline;
use DateTimeImmutable;
use DateTimeZone;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * @phpstan-import-type Transaction from CoolingOffDeadline
 * @phpstan-import-type Notice from CoolingOffDeadline
 */
final class CoolingOffDeadlineTest extends TestCase
{
    /** @param Notice $notice */
    #[DataProvider('noticeCases')]
    public function testNoticeDeadline(string $purchased, array $notice, string $case, string $baseDay, string $day, string $endsAt): void
    {
        $result = new CoolingOffDeadline()->eea(
            self::transaction($purchased),
            null,
            'FR',
            self::zonesByCountry(),
            ['tx_first' => $notice],
        );

        static::assertNotNull($result);
        static::assertSame($case, $result['countriesChecked']['FR']['evidenceCase']);
        static::assertSame($baseDay, $result['countriesChecked']['FR']['baseDay']);
        static::assertSame(28, $result['countriesChecked']['FR']['marginDays']);
        static::assertSame($day, $result['deadline']['day']);
        $cutoff = new DateTimeImmutable($endsAt);
        static::assertLessThan($result['deadline']['endsAt'], $cutoff->modify('-1 microsecond'));
        static::assertEquals($cutoff, $result['deadline']['endsAt']);
    }

    /** @return iterable<string, array{string, Notice, string, string, string, string}> */
    public static function noticeCases(): iterable
    {
        yield 'timely notice' => [
            '2027-02-28T23:30:00Z', ['timely' => 'notice'], 'timely',
            '2027-03-15', '2027-04-12', '2027-04-12T22:00:00Z',
        ];
        yield 'verified late receipt' => [
            '2027-02-28T23:30:00Z', ['late' => ['receivedOn' => '2027-05-10', 'source' => 'receipt']], 'late',
            '2027-05-24', '2027-06-21', '2027-06-21T22:00:00Z',
        ];
        yield 'unverified notice without a future holiday calendar' => [
            '2027-02-28T23:30:00Z', [], 'outside_limit',
            '2028-03-15', '2028-04-12', '2028-04-12T22:00:00Z',
        ];
        yield 'New Year’s Day at both ends of the outside-limit calculation' => [
            '2025-12-17T23:30:00Z', [], 'outside_limit',
            '2027-01-01', '2027-01-29', '2027-01-29T23:00:00Z',
        ];
        yield 'send date without verified receipt' => [
            '2025-12-17T23:30:00Z', ['late' => ['receivedOn' => null, 'source' => 'send log']], 'outside_limit',
            '2027-01-01', '2027-01-29', '2027-01-29T23:00:00Z',
        ];
        yield 'outside limit from leap day' => [
            '2028-02-15T12:00:00Z', [], 'outside_limit',
            '2029-02-28', '2029-03-28', '2029-03-28T22:00:00Z',
        ];
        yield 'receipt on the clamped anniversary of a leap-day purchase' => [
            '2028-02-29T12:00:00Z', ['late' => ['receivedOn' => '2029-02-28', 'source' => 'receipt']], 'late',
            '2029-03-14', '2029-04-11', '2029-04-11T22:00:00Z',
        ];
        yield 'receipt one day after the clamped anniversary' => [
            '2028-02-29T12:00:00Z', ['late' => ['receivedOn' => '2029-03-01', 'source' => 'receipt']], 'outside_limit',
            '2029-03-14', '2029-04-11', '2029-04-11T22:00:00Z',
        ];
    }

    public function testCoverageOnlyAppliesFromItsApprovedStartAndWithoutAFailure(): void
    {
        $calculator = new CoolingOffDeadline();
        $purchase = self::transaction('2025-12-17T23:30:00Z');
        $zonesByCountry = self::zonesByCountry();
        $coverage = ['startsOn' => '2025-12-18', 'source' => 'written coverage', 'version' => 'v1'];

        $covered = $calculator->eea($purchase, null, null, $zonesByCountry, approvedNoticeCoverage: $coverage);
        static::assertSame('2026-01-29', $covered['deadline']['day'] ?? null);
        static::assertSame('written coverage (v1)', $covered['countriesChecked']['FR']['noticeSource'] ?? null);

        $fallbacks = [
            $calculator->eea($purchase, null, null, $zonesByCountry, approvedNoticeCoverage: [...$coverage, 'startsOn' => '']),
            $calculator->eea($purchase, null, null, $zonesByCountry, approvedNoticeCoverage: [...$coverage, 'startsOn' => '2025-12-19']),
            $calculator->eea($purchase, null, null, $zonesByCountry, ['tx_first' => ['failed' => true]], $coverage),
            $calculator->eea($purchase, null, null, $zonesByCountry, ['other_transaction' => ['timely' => 'notice']]),
        ];
        foreach ($fallbacks as $fallback) {
            static::assertSame('2027-01-29', $fallback['deadline']['day'] ?? null);
            static::assertSame('outside_limit', $fallback['countriesChecked']['FR']['evidenceCase'] ?? null);
        }
    }

    public function testKeepsTheLatestReliableDeadlineAndItsSource(): void
    {
        $calculator = new CoolingOffDeadline();
        $purchase = self::transaction('2027-03-12T23:30:00Z');
        $notice = ['tx_first' => ['timely' => 'receipt']];
        $earlier = ['at' => '2027-03-28', 'source' => 'Paddle'];
        $later = ['at' => '2027-05-01', 'source' => 'Support message'];
        $exact = ['at' => new DateTimeImmutable('2027-05-02T15:00:00+01:00'), 'source' => 'Paddle written answer'];

        $local = $calculator->eea($purchase, null, null, self::zonesByCountry(), $notice, purchaseDeadlines: ['tx_first' => [$earlier]]);
        $extended = $calculator->eea($purchase, null, null, self::zonesByCountry(), $notice, purchaseDeadlines: ['tx_first' => [$later, $earlier]]);
        $timed = $calculator->eea($purchase, null, null, self::zonesByCountry(), $notice, purchaseDeadlines: ['tx_first' => [$later, $exact]]);
        $uncertain = $calculator->eea($purchase, null, null, self::zonesByCountry(), ['tx_first' => ['laterDateUnverified' => true]]);

        static::assertSame('2027-04-24', $local['deadline']['day'] ?? null);
        static::assertNotNull($extended);
        static::assertEquals(new DateTimeImmutable('2027-05-01T22:00:00Z'), $extended['deadline']['endsAt']);
        static::assertSame('Support message', $extended['deadline']['source']);
        static::assertSame('receipt', $extended['countriesChecked']['FR']['noticeSource']);
        static::assertEquals(new DateTimeImmutable('2027-05-02T14:00:00.000001Z'), $timed['deadline']['endsAt'] ?? null);
        static::assertNull($uncertain);
    }

    public function testChecksBothCountriesAndKeepsTheLaterCutoff(): void
    {
        $result = new CoolingOffDeadline()->eea(
            self::transaction('2027-03-13T12:00:00Z'),
            null,
            'PT',
            self::zonesByCountry(),
            ['tx_first' => ['timely' => 'notice']],
        );

        static::assertNotNull($result);
        static::assertSame('PT', $result['country']);
        static::assertSame('Atlantic/Azores', $result['deadline']['zone']);
        static::assertSame('2027-04-24', $result['deadline']['day']);
        static::assertEquals(new DateTimeImmutable('2027-04-25T00:00:00Z'), $result['deadline']['endsAt']);
        static::assertEquals(new DateTimeImmutable('2027-04-24T22:00:00Z'), $result['countriesChecked']['FR']['deadline']['endsAt']);
    }

    public function testAnIncompleteRecordLeavesExpiryUnknown(): void
    {
        $calculator = new CoolingOffDeadline();
        $purchase = self::transaction('2025-12-17T23:30:00Z');
        $zonesByCountry = self::zonesByCountry();

        static::assertNull($calculator->eea([...$purchase, 'country' => null], null, 'FR', $zonesByCountry));
        static::assertNull($calculator->eea([...$purchase, 'capturedAt' => null], null, null, $zonesByCountry));
        static::assertNull($calculator->eea($purchase, null, 'DE', $zonesByCountry));
    }

    public function testUsesTheLaterTransactionTimeAndOnlyASwitchReplacesTheFirstPurchase(): void
    {
        $calculator = new CoolingOffDeadline();
        $first = self::transaction('2027-02-28T22:00:00Z', '2027-02-28T23:30:00Z');
        $switch = [...self::transaction('2027-03-12T23:30:00Z', '2027-03-12T22:00:00Z'), 'id' => 'tx_switch'];
        $notice = ['tx_first' => ['timely' => 'first notice'], 'tx_switch' => ['timely' => 'switch notice']];
        $original = $calculator->eea($first, null, null, self::zonesByCountry(), $notice);
        $switched = $calculator->eea($first, $switch, null, self::zonesByCountry(), $notice);

        static::assertSame('tx_first', $original['transaction'] ?? null);
        static::assertSame('2027-04-12', $original['deadline']['day']);
        static::assertSame('tx_switch', $switched['transaction'] ?? null);
        static::assertSame('2027-04-24', $switched['deadline']['day']);
        static::assertEquals(new DateTimeImmutable('2027-03-12T23:30:00Z'), $switched['purchasedAt']);
    }

    public function testBritishPurchaseUsesLondonAndOnlyAVerifiedBritishAnnualRenewalCanRestartIt(): void
    {
        $calculator = new CoolingOffDeadline();
        $first = new DateTimeImmutable('2026-12-10T23:30:00Z');
        $renewal = new DateTimeImmutable('2027-12-10T23:30:00Z');
        $lagos = new DateTimeZone('Africa/Lagos');
        $gb = $calculator->baseline('GB', $first, $lagos, null, true);
        $ng = $calculator->baseline('NG', $first, $lagos, $renewal, true);
        $renewed = $calculator->baseline('GB', $first, $lagos, $renewal, true);

        static::assertSame('Europe/London', $gb['zone'] ?? null);
        static::assertEquals(new DateTimeImmutable('2026-12-25T00:00:00Z'), $gb['endsAt']);
        static::assertSame('2026-12-25', $ng['day'] ?? null);
        static::assertSame('2027-12-24', $renewed['day'] ?? null);
        static::assertNull($calculator->baseline('GB', $first, $lagos, $renewal, false));
    }

    /** @return Transaction */
    private static function transaction(string $billedAt, ?string $capturedAt = null): array
    {
        return [
            'id' => 'tx_first',
            'country' => 'FR',
            'billedAt' => new DateTimeImmutable($billedAt),
            'capturedAt' => new DateTimeImmutable($capturedAt ?? $billedAt),
        ];
    }

    /** @return array<string, non-empty-list<DateTimeZone>> */
    private static function zonesByCountry(): array
    {
        return [
            'FR' => [new DateTimeZone('Europe/Paris')],
            'PT' => [new DateTimeZone('Europe/Lisbon'), new DateTimeZone('Atlantic/Azores')],
        ];
    }
}
