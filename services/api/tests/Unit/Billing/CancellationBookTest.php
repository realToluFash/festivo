<?php

declare(strict_types=1);

namespace App\Tests\Unit\Billing;

use App\Domain\Billing\Cancellation\Cancellation;
use App\Domain\Billing\Cancellation\CancellationBook;
use App\Domain\Billing\Cancellation\CancellationWording;
use App\Domain\Billing\Cancellation\CaseChecks;
use App\Domain\Billing\Cancellation\CaseEditor;
use App\Domain\Billing\Cancellation\CaseReopener;
use App\Domain\Billing\Cancellation\NoticeOutcome;
use App\Domain\Billing\Cancellation\NoticeReading;
use App\Domain\Billing\Cancellation\RetainedShare;
use App\Enum\NoticeEvidenceKind as Kind;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;

/** @phpstan-import-type Answer from CancellationBook
 *  @phpstan-import-type Notice from CancellationBook
 *  @phpstan-import-type Payment from CancellationBook
 *  @phpstan-import-type Purchase from CancellationBook
 *  @phpstan-import-type Sent from CancellationBook */
final class CancellationBookTest extends TestCase
{
    private const string NOW = '2029-06-01T12:00:00Z';

    /** @param list<Notice> $entries */
    #[Test]
    #[DataProvider('lastDays')]
    public function theLeastLastDayFollowsTheCalendarOfThePurchase(string $where, string $day, array $entries, string $last): void
    {
        self::assertSame($last, new NoticeReading(self::purchase('a', ['where' => $where, 'day' => $day]), $entries)->leastLastDay());
    }

    /** @return iterable<string, array{string, string, list<Notice>, string}> */
    public static function lastDays(): iterable
    {
        yield 'on time' => ['uk', '2027-05-01', [self::notice(Kind::OnTime)], '2027-05-15'];
        yield 'a UK late notice counts its own day as day 1' => ['uk', '2027-05-01', [self::notice(Kind::Late, '2027-05-10')], '2027-05-23'];
        yield 'an EEA late notice counts from the next' => ['eea', '2027-05-01', [self::notice(Kind::Late, '2027-05-10')], '2027-05-24'];
        yield 'a later day given stands' => ['uk', '2027-05-01', [self::notice(Kind::LaterGiven, '2027-05-24'), self::notice(Kind::Late, '2027-05-10')], '2027-05-24'];
        yield 'an earlier day given shortens nothing' => ['uk', '2027-05-01', [self::notice(Kind::LaterGiven, '2027-05-03'), self::notice(Kind::OnTime)], '2027-05-15'];
        yield 'UK, no notice, 14th day 1 Mar 2027' => ['uk', '2027-02-15', [], '2028-02-29'];
        yield 'UK, no notice, 14th day 29 Feb 2028' => ['uk', '2028-02-15', [], '2029-02-28'];
        yield 'EEA, no notice, 12 calendar months' => ['eea', '2027-02-15', [], '2028-03-01'];
        yield 'EEA, no notice, 14th day 29 Feb 2028' => ['eea', '2028-02-15', [], '2029-02-28'];
        yield 'withdrawn proof falls back' => ['uk', '2027-02-15', [self::notice(Kind::NotProven, corrects: 'n'), [...self::notice(Kind::OnTime), 'id' => 'n']], '2028-02-29'];
    }

    #[Test]
    public function outsideTheUkEuAndEeaNoNoticeLeavesNoLastDay(): void
    {
        self::assertTrue(new NoticeReading(self::purchase('a', ['where' => 'elsewhere']), [])->isLastDayUnknown());
        self::assertTrue(new NoticeReading(self::purchase('a', ['where' => 'nigeria']), [])->isLastDayUnknown());
        self::assertFalse(new NoticeReading(self::purchase('a', ['where' => 'elsewhere']), [self::notice(Kind::OnTime)])->isLastDayUnknown());
    }

    /** @param non-empty-list<Notice> $entries */
    #[Test]
    #[DataProvider('outcomes')]
    public function oneEntrySettlesHowTheNoticeCame(array $entries, Kind $kind, ?string $on): void
    {
        foreach ([$entries, Vec\reverse($entries)] as $standing) {
            $outcome = NoticeOutcome::of($standing);
            self::assertSame([$kind, $on], [$outcome['kind'] ?? null, $outcome['on'] ?? null]);

            $reading = new NoticeReading(self::purchase('a'), $standing);
            self::assertSame(Kind::OnTime === $kind, $reading->isOnTime());
            self::assertSame(Kind::OnTime !== $kind && Kind::Late !== $kind, $reading->isUnproven());
        }
    }

    /** @return iterable<string, array{non-empty-list<Notice>, Kind, ?string}> */
    public static function outcomes(): iterable
    {
        $onTime = self::notice(Kind::OnTime);
        yield 'on time' => [[$onTime, self::notice(Kind::LaterGiven, '2027-05-24')], Kind::OnTime, null];
        yield 'missing outranks on time' => [[$onTime, self::notice(Kind::Missing)], Kind::Missing, null];
        yield 'not proven outranks on time' => [[$onTime, self::notice(Kind::NotProven)], Kind::NotProven, null];
        yield 'late with no day outranks on time' => [[$onTime, self::notice(Kind::LateUnknown)], Kind::LateUnknown, null];
        yield 'the last receipt outranks them all' => [
            [self::notice(Kind::Late, '2027-05-10'), self::notice(Kind::Missing), self::notice(Kind::Late, '2027-05-12'), $onTime], Kind::Late, '2027-05-12',
        ];
    }

    /** @param Sent $sent */
    #[Test]
    #[DataProvider('refusals')]
    public function aRequestOnTheLastDayIsInTimeAndTheNextIsLate(string $day, array $entries, array $sent, string $lastDay, ?string $refusal): void
    {
        /** @var list<Notice> $entries */
        $book = self::book([self::case('c', 'a', $sent)], [self::purchase('a', ['day' => $day, 'paidAt' => $day . 'T09:00:00Z'])], notices: ['a' => $entries]);
        $case = $book->case('c') ?? self::fail('The case is on the book.');
        $found = new CaseChecks($book, new CancellationWording('en'))->close($case, ['what' => 'late', 'lastDay' => $lastDay, 'legal' => 'Review 12', 'review' => 'confirms', 'reason' => 'Late', 'keptAt' => 'Ticket 1']);

        self::assertSame($refusal, $found['lastDay'][0] ?? null);
        self::assertSame(null === $refusal, [] === $found);
    }

    /** @return iterable<string, array{string, list<Notice>, Sent, string, ?string}> */
    public static function refusals(): iterable
    {
        $late = [self::notice(Kind::Late, '2027-05-10')];
        yield '23 May is in time' => ['2027-05-01', $late, self::sent('2027-05-23'), '2027-05-23', 'validation.cancellation_in_time_least_same'];
        yield '24 May is past it' => ['2027-05-01', $late, self::sent('2027-05-24'), '2027-05-23', null];
        yield '24 May in Paris is still 23 May in London' => ['2027-05-01', $late, ['date' => '2027-05-24', 'time' => '00:30', 'zone' => 'Europe/Paris'], '2027-05-23', 'validation.cancellation_in_time_least_was'];
        yield 'a later documented day of 24 May' => ['2027-05-01', [self::notice(Kind::LaterGiven, '2027-05-24'), ...$late], self::sent('2027-05-24'), '2027-05-24', 'validation.cancellation_in_time_least_same'];
        yield 'a last day typed too early' => ['2027-05-01', $late, self::sent('2027-05-24'), '2027-05-22', 'validation.cancellation_last_day_early'];
        yield 'a last day typed past the request' => ['2027-05-01', $late, self::sent('2027-05-24'), '2027-05-30', 'validation.cancellation_in_time_same'];
        yield 'missing notice, 29 Feb 2028' => ['2027-02-15', [], self::sent('2028-02-29'), '2028-02-29', 'validation.cancellation_in_time_least_same'];
        yield 'missing notice, 1 Mar 2028' => ['2027-02-15', [], self::sent('2028-03-01'), '2028-02-29', null];
        yield 'missing notice, 28 Feb 2029' => ['2028-02-15', [], self::sent('2029-02-28'), '2029-02-28', 'validation.cancellation_in_time_least_same'];
        yield 'missing notice, 1 Mar 2029' => ['2028-02-15', [], self::sent('2029-03-01'), '2029-02-28', null];
    }

    #[Test]
    public function aLateNoticeCannotComeBeforeThePayment(): void
    {
        $checks = new CaseChecks(self::book([], [self::purchase('a', ['day' => '2027-05-01'])]), new CancellationWording('en'));
        $refusalOf = static fn (string $kind, string $on): ?array => $checks->notice(['kind' => $kind, 'on' => $on, 'source' => 'Ticket 1', 'dated' => '2027-05-02'], null, 'a')['on'] ?? null;

        self::assertSame(['validation.cancellation_notice_received_early', ['day' => new CancellationWording('en')->day('2027-05-01')]], $refusalOf('late', '2027-04-30'));
        self::assertNull($refusalOf('late', '2027-05-01'));
        self::assertNull($refusalOf('later_given', '2027-04-30'));
    }

    #[Test]
    public function aLateRefusalNeedsANoticeOutsideTheUkEuAndEeaAndLegalsReview(): void
    {
        $reviewed = ['legal' => 'Review 9', 'review' => 'confirms'];

        self::assertSame(['what'], self::closing([], '2028-12-01', $reviewed), 'however old the request');
        self::assertSame(['legal', 'review'], self::closing([self::notice(Kind::OnTime)], '2027-06-01', []));
        self::assertSame(['review'], self::closing([self::notice(Kind::OnTime)], '2027-06-01', ['legal' => 'Review 9', 'review' => 'open']));
        self::assertSame([], self::closing([self::notice(Kind::OnTime)], '2027-06-01', $reviewed));
        self::assertSame(['what'], self::closing([self::notice(Kind::LaterReported), self::notice(Kind::OnTime)], '2027-06-01', $reviewed), 'a later day is reported and not settled');
    }

    #[Test]
    public function withdrawingTheOnlyNoticeOutsideTheUkEuAndEeaOpensALateRefusalAgain(): void
    {
        $closure = ['what' => 'late', 'lastDay' => '2027-05-15', 'legal' => 'Review 9', 'reason' => 'Late', 'keptAt' => 'Ticket 1', 'at' => self::NOW, 'by' => 'Ana', 'reopened' => null];
        $refused = CaseEditor::changed(self::case('c', 'a', self::sent('2028-12-01')), ['closures' => [$closure]]);
        $proven = [self::notice(Kind::OnTime)];
        $withdrawn = [self::notice(Kind::NotProven, corrects: Kind::OnTime->value), ...$proven];

        self::assertSame([], CaseReopener::reopening(self::book([$refused], [self::canada()], notices: ['a' => $proven])));

        $book = self::book([$refused], [self::canada()], notices: ['a' => $withdrawn]);
        $opened = CaseReopener::reopening($book);
        self::assertSame(['noticeUnproven'], Vec\map($opened, static fn (Cancellation $case): ?string => $case->record['closures'][0]['reopened']['why']['code'] ?? null));
        self::assertContains('noticeMissing', Vec\map($book->with($opened[0])->outstanding($opened[0]), static fn (array $reason): string => $reason['code']));
    }

    #[Test]
    public function aMessageSentBeforeThePaymentIsNotAboutIt(): void
    {
        $case = self::case('c', 'a', self::sent('2028-11-05'));
        $sent = ['date' => '2028-10-20', 'time' => '10:00', 'zone' => 'Europe/London'];
        $form = [...$sent, 'origin' => 'soirely', 'purchase' => 'a', 'gotDate' => '2028-10-20', 'gotTime' => '11:00', 'keptAt' => 'Ticket 2'];

        self::assertSame(['purchase' => ['validation.cancellation_purchase_before']], new CaseChecks(self::book([], [self::purchase('a')]), new CancellationWording('en'))->record($form));
        self::assertSame(['date' => ['validation.cancellation_sent_before_all']], new CaseChecks(self::book([$case], [self::purchase('a')]), new CancellationWording('en'))->sentOn($case, [...$sent, 'proof' => 'Ticket 3', 'why' => 'Misread']));
    }

    #[Test]
    public function aRefundMatchedToTheEarlierCaseCountsOnceOnTheCaseThatShowsTheBalance(): void
    {
        $first = self::case('c', 'a', self::sent('2028-11-20'));
        $own = self::case('d', 'b', self::sent('2028-12-05'));
        $book = self::book([$own, $first], [self::purchase('b', ['paidAt' => '2028-12-01T09:00:00Z', 'renewal' => true]), self::purchase('a')], refunded: ['b' => 1000], answers: ['b' => [
            ['id' => 'r', 'look' => 'refunded', 'cents' => 1000, 'adjustment' => 'adj', 'at' => self::NOW, 'forCase' => 'c', 'matchedBy' => 'Ana'],
        ]]);
        $refund = Vec\filter($book->outstanding($own), static fn (array $reason): bool => 'refund' === $reason['key'])[0] ?? self::fail('The rest is still owed.');

        self::assertSame(['refundPartly', 1000, 2000], [$refund['code'], $refund['params']['refunded'], $refund['params']['still']]);
    }

    #[Test]
    public function aSettledCaseOffersAMatchOnlyWhileARefundIsNotMatchedToIt(): void
    {
        $case = self::case('c', 'a', self::sent('2028-11-11', '09:00', 'UTC'));
        $message = $case->record['messages'][0];
        $case = CaseEditor::changed($case, ['messages' => [[...$message, 'handoff' => ['kind' => 'passed', 'at' => self::NOW, 'why' => null]]]]);
        $case = CaseEditor::changed($case, ['acknowledged' => ['by' => 'paddle', 'at' => self::NOW, 'channel' => 'email', 'states' => '2028-11-11']]);
        $case = CaseEditor::changed($case, ['proof' => ['information' => 'Ticket 1', 'request' => 'Ticket 2'], 'kept' => ['cents' => 800, 'evidence' => 'adj']]);
        $offers = static function (?string $forCase) use ($case): bool {
            $book = self::book([$case], [self::purchase('a')], refunded: ['a' => 2200], ends: ['sub' => ['at' => self::NOW, 'scheduled' => false]], coverage: '2028-01-01', answers: ['a' => [
                ['id' => 'r', 'look' => 'refunded', 'cents' => 2200, 'adjustment' => 'adj', 'at' => self::NOW, 'forCase' => $forCase, 'matchedBy' => null],
            ]]);
            self::assertSame([], $book->outstanding($case));
            self::assertSame(['a'], $book->matchable($case)['direct']);

            return Iter\contains($book->acts($case), 'match');
        };

        self::assertTrue($offers(null));
        self::assertFalse($offers('c'), 'what Paddle kept is no reason to match');
    }

    /** @param array<string, mixed> $purchase */
    #[Test]
    #[DataProvider('shares')]
    public function theMostPaddleMayKeep(array $purchase, ?string $coverage, ?string $sentTime, bool $proof, string $code, int $cents): void
    {
        $sent = null === $sentTime ? null : ['date' => Str\slice($sentTime, 0, 10), 'time' => Str\slice($sentTime, 11), 'zone' => 'UTC'];
        $case = self::case('c', 'a', $sent);
        $case = CaseEditor::changed($case, ['proof' => $proof ? ['information' => 'Ticket 1', 'request' => 'Ticket 2'] : null]);
        $book = self::book([$case], [self::purchase('a', $purchase)], coverage: $coverage);
        $share = RetainedShare::allowed($book, $case);

        self::assertSame([$code, $cents], [$share['code'], $share['cents']]);
    }

    /** @return iterable<string, array{array<string, mixed>, ?string, ?string, bool, string, int}> */
    public static function shares(): iterable
    {
        yield 'nothing before Legal records it' => [[], null, '2028-11-11 09:00', true, 'notCovered', 0];
        yield 'nothing for a payment before it starts' => [[], '2028-11-02', '2028-11-11 09:00', true, 'notCovered', 0];
        yield 'under 24 hours' => [[], '2028-01-01', '2028-11-02 08:59', true, 'most', 0];
        yield 'ten full days of 30' => [[], '2028-01-01', '2028-11-11 09:00', true, 'most', 1000];
        yield 'without the proof' => [[], '2028-01-01', '2028-11-11 09:00', false, 'noProof', 0];
        yield 'an unknown sending date' => [[], '2028-01-01', null, true, 'undated', 0];
        yield 'a changed plan' => [['planChanged' => true], '2028-01-01', '2028-11-11 09:00', true, 'planChanged', 0];
        yield 'a renewal' => [['renewal' => true], '2028-01-01', '2028-11-11 09:00', true, 'renewal', 0];
        yield 'a UK yearly renewal with no verified notice' => [['renewal' => true, 'interval' => 'year'], '2028-01-01', '2028-11-11 09:00', true, 'renewal', 0];
    }

    #[Test]
    public function aUkYearlyRenewalWithItsNoticeOnTimeAllowsAShare(): void
    {
        $book = self::book([self::case('c', 'a', self::sent('2028-11-11', '09:00', 'UTC'))], [self::purchase('a', ['renewal' => true, 'interval' => 'year'])], notices: ['a' => [self::notice(Kind::OnTime)]], coverage: '2028-01-01');

        self::assertSame(1000, RetainedShare::allowed($book, $book->cases[0])['cents']);
    }

    #[Test]
    public function keepingMoreThanTheShareLeavesTheRestOwedAndKeepingLessIsAccepted(): void
    {
        $settles = static function (int $kept): array {
            $case = self::case('c', 'a', self::sent('2028-11-11', '09:00', 'UTC'));
            $case = CaseEditor::changed($case, ['proof' => ['information' => 'Ticket 1', 'request' => 'Ticket 2']]);
            $case = CaseEditor::changed($case, ['kept' => ['cents' => $kept, 'evidence' => 'adj']]);
            $book = self::book([$case], [self::purchase('a')], refunded: ['a' => 3000 - $kept], coverage: '2028-01-01');

            return Vec\filter($book->outstanding($case), static fn (array $reason): bool => 'refund' === $reason['key']);
        };

        self::assertSame(500, $settles(1500)[0]['params']['still'] ?? null);
        self::assertSame([], $settles(800));
    }

    #[Test]
    public function aLaterChargeIsShownOnOneCaseAndGoesBackWhenItsOwnIsClosed(): void
    {
        $november = self::purchase('a');
        $december = self::purchase('b', ['paidAt' => '2028-12-01T09:00:00Z', 'renewal' => true]);
        $first = self::case('c', 'a', self::sent('2028-11-20'));
        $own = self::case('d', 'b', self::sent('2028-12-05'));
        $book = self::book([$own, $first], [$december, $november]);

        self::assertSame('d', $book->holderOf('b')?->id);
        self::assertSame(['on' => '2028-12-04', 'from' => 'a'], $book->due($own), 'the earlier deadline stands');
        self::assertTrue($book->isDueInFull($own));
        self::assertContains('refundElsewhere', Vec\map($book->outstanding($first), static fn (array $reason): string => $reason['code']));

        $own = CaseEditor::changed($own, ['closures' => [['what' => 'mistake', 'lastDay' => null, 'legal' => null, 'reason' => 'x', 'keptAt' => 'y', 'at' => self::NOW, 'by' => 'Ana', 'reopened' => null]]]);
        self::assertSame('c', self::book([$own, $first], [$december, $november])->holderOf('b')?->id);
    }

    #[Test]
    public function aChargeLaterTheSameDayIsLaterAndADayWithNoTimeProvesNoOrder(): void
    {
        $purchase = self::purchase('a');
        $sameDay = self::purchase('b', ['paidAt' => '2028-11-20T18:00:00Z', 'renewal' => true]);

        self::assertSame(['b'], self::book([self::case('c', 'a', self::sent('2028-11-20', '10:00'))], [$sameDay, $purchase])->laterCharges(self::case('c', 'a', self::sent('2028-11-20', '10:00'))));
        self::assertFalse(self::book([], [$sameDay, $purchase])->isSentBefore(self::sent('2028-11-20', ''), 'b'));
        self::assertTrue(self::book([], [$sameDay, $purchase])->isSentBefore(self::sent('2028-11-19', ''), 'b'));
    }

    #[Test]
    #[TestWith(['pt-PT', '25/11/2026', "12\u{a0}390,50\u{a0}£", 'Londres'])]
    #[TestWith(['pt-BR', '25 de nov. de 2026', "12\u{a0}390,50\u{a0}£", 'Londres'])]
    #[TestWith(['es-MX', '25 nov 2026', "12.390,50\u{a0}GBP", 'Londres'])]
    public function daysFollowTheRegionAndAmountsAndCitiesTheLanguage(string $tag, string $day, string $amount, string $city): void
    {
        $wording = new CancellationWording($tag);

        self::assertSame([$day, $amount, $city], [$wording->day('2026-11-25'), $wording->money(1239050, 'GBP'), $wording->city('Europe/London')]);
    }

    #[Test]
    public function anUndatedPaddleCaseSettlesOnceEveryPaymentIsBack(): void
    {
        $case = self::case('c', 'a', null);
        $message = $case->record['messages'][0];
        $case = CaseEditor::changed($case, ['messages' => [[...$message, 'origin' => 'paddle', 'handoff' => ['kind' => 'direct', 'at' => null, 'why' => null]]]]);
        $case = CaseEditor::changed($case, ['acknowledged' => ['by' => 'paddle', 'at' => self::NOW, 'channel' => 'email', 'states' => '2028-11-03']]);
        $purchases = [self::purchase('b', ['paidAt' => '2028-12-01T09:00:00Z', 'renewal' => true]), self::purchase('a')];
        $left = static fn (int $first, int $second = 0): array => Vec\map(self::book([$case], $purchases, refunded: ['a' => $first, 'b' => $second], ends: ['sub' => ['at' => self::NOW, 'scheduled' => false]], notices: ['a' => [self::notice(Kind::OnTime)]])->outstanding($case), static fn (array $reason): string => $reason['key']);

        self::assertSame(['later-b'], $left(3000));
        self::assertSame([], $left(3000, 3000));
    }

    /** @param list<Notice> $entries
     * @param array<string, string> $more
     *
     *  @return list<string> the fields that stop a Canadian purchase's request being refused as late */
    private static function closing(array $entries, string $sentOn, array $more): array
    {
        $book = self::book([self::case('c', 'a', self::sent($sentOn))], [self::canada()], notices: ['a' => $entries]);

        return Vec\keys(new CaseChecks($book, new CancellationWording('en'))->close($book->cases[0], ['what' => 'late', 'lastDay' => '2027-05-15', 'reason' => 'Late', 'keptAt' => 'Ticket 1', ...$more]));
    }

    /** @param list<Cancellation> $cases
     *  @param list<Purchase> $purchases
     *  @param array<string, int> $refunded
     *  @param array<string, list<Notice>> $notices
     *  @param array<string, array{at: string, scheduled: bool}> $ends
     *  @param array<string, list<Answer>> $answers */
    private static function book(array $cases, array $purchases, array $refunded = [], array $notices = [], array $ends = [], ?string $coverage = null, array $answers = []): CancellationBook
    {
        $byId = [];
        $payments = [];

        foreach ($purchases as $purchase) {
            $id = $purchase['invoiceId'];
            $byId[$id] = $purchase;
            $payments[$id] = ['invoiceId' => $id, 'number' => $id, 'issued' => $purchase['issued'], 'currency' => 'GBP', 'taken' => 3000, 'refunded' => $refunded[$id] ?? 0, 'open' => null, 'answers' => $answers[$id] ?? []];
        }

        return new CancellationBook($cases, $byId, $payments, $notices, $ends, $coverage, self::NOW);
    }

    /** @return Purchase */
    private static function canada(): array
    {
        return self::purchase('a', ['where' => 'elsewhere', 'country' => 'CA', 'day' => '2027-05-01', 'paidAt' => '2027-05-01T09:00:00Z']);
    }

    /** @param array<string, mixed> $changes
     *  @return Purchase */
    private static function purchase(string $id, array $changes = []): array
    {
        /** @var Purchase */
        return [
            'invoiceId' => $id, 'number' => $id, 'transaction' => 'txn_' . $id, 'subscription' => 'sub', 'plan' => 'solo', 'interval' => 'month',
            'issued' => '2028-11-01', 'day' => '2028-11-01', 'from' => '2028-11-01', 'to' => '2028-12-01', 'startsAt' => '2028-11-01T08:00:00Z', 'paidAt' => '2028-11-01T09:00:00Z',
            'country' => 'GB', 'where' => 'uk', 'zone' => 'Europe/London', 'renewal' => false, 'planChanged' => false,
            ...$changes,
        ];
    }

    /** @param ?Sent $sent */
    private static function case(string $id, string $invoiceId, ?array $sent): Cancellation
    {
        return new Cancellation($id, $invoiceId, null, [
            'messages' => [['origin' => 'soirely', 'sent' => $sent, 'sentProof' => null, 'sentBefore' => [], 'keptAt' => 'Ticket ' . $id, 'received' => self::NOW, 'handoff' => ['kind' => 'waiting', 'at' => null, 'why' => null]]],
            'acknowledged' => null, 'kept' => null, 'proof' => null, 'separate' => null, 'purchaseBefore' => [], 'followUps' => [], 'closures' => [],
        ]);
    }

    /** @return Sent */
    private static function sent(string $date, string $time = '12:00', string $zone = 'Europe/London'): array
    {
        /** @var Sent */
        return ['date' => $date, 'time' => $time, 'zone' => $zone];
    }

    /** @return Notice */
    private static function notice(Kind $kind, ?string $on = null, ?string $corrects = null): array
    {
        return ['id' => $kind->value, 'kind' => $kind, 'on' => $on, 'source' => 'Ticket', 'dated' => '2027-05-02', 'at' => self::NOW, 'by' => 'Ana', 'corrects' => $corrects, 'wrong' => null];
    }
}
