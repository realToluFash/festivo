<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use App\Enum\NoticeEvidenceKind;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

/** One organisation's immediate cancellations beside its plan payments, and what follows from both: which charges a cancellation covers, which case shows a payment's balance, and what is still outstanding (sc-202823). It reads and writes nothing.
 *  @phpstan-type Sent array{date: string, time: string, zone: non-empty-string}
 *  @phpstan-type Said array{code: string, params: array<string, int|string>}
 *  @phpstan-type Handoff array{kind: 'waiting'|'passed'|'failed'|'direct', at: ?string, why: ?string}
 *  @phpstan-type SentBefore array{sent: Sent, proof: ?string, why: string, at: string, by: string}
 *  @phpstan-type Message array{origin: 'soirely'|'paddle', sent: ?Sent, sentProof: ?string, sentBefore: list<SentBefore>, keptAt: string, received: string, handoff: Handoff}
 *  @phpstan-type Acknowledged array{by: 'soirely'|'paddle', at: string, channel: 'email'|'page'|'letter', states: string}
 *  @phpstan-type Kept array{cents: int, evidence: string}
 *  @phpstan-type Proof array{information: string, request: string}
 *  @phpstan-type PurchaseBefore array{invoiceId: string, sent: ?Sent, kept: ?Kept, proof: ?Proof, separate: ?string, why: Said, evidence: string, at: string, by: string}
 *  @phpstan-type FollowUp array{at: string, by: string, did: 'paddle'|'legal'|'buyer', keptAt: string}
 *  @phpstan-type Reopening array{why: Said, keptAt: Said, at: string, by: ?string}
 *  @phpstan-type Closure array{what: 'late'|'mistake'|'moved', lastDay: ?string, legal: ?string, reason: string, keptAt: string, at: string, by: string, reopened: ?Reopening}
 *  @phpstan-type Record array{messages: non-empty-list<Message>, acknowledged: ?Acknowledged, kept: ?Kept, proof: ?Proof, separate: ?string, purchaseBefore: list<PurchaseBefore>, followUps: list<FollowUp>, closures: list<Closure>}
 *  @phpstan-type Purchase array{invoiceId: string, number: string, transaction: string, subscription: ?string, plan: 'solo'|'agency', interval: 'month'|'year', issued: string, day: string, from: ?string, to: ?string, startsAt: ?string, paidAt: string, country: string, where: 'uk'|'eea'|'nigeria'|'elsewhere', zone: non-empty-string, renewal: bool, planChanged: bool}
 *  @phpstan-type Asked array{id: string, look: 'awaiting'|'requested', cents: int, forCase: ?string}
 *  @phpstan-type Answer array{id: string, look: 'refunded'|'declined'|'unmade', cents: int, adjustment: ?string, at: string, forCase: ?string, matchedBy: ?string}
 *  @phpstan-type Payment array{invoiceId: string, number: string, issued: string, currency: string, taken: int, refunded: int, open: ?Asked, answers: list<Answer>}
 *  @phpstan-type Notice array{id: string, kind: NoticeEvidenceKind, on: ?string, source: string, dated: string, at: string, by: string, corrects: ?string, wrong: ?string}
 *  @phpstan-type End array{at: string, scheduled: bool}
 *  @phpstan-type Reason array{key: string, code: string, params: array<string, int|string>} */
final readonly class CancellationBook
{
    public const int REFUND_DAYS = 14;

    /** @param list<Cancellation> $cases newest first
     *  @param array<string, Purchase> $purchases by invoice, newest first
     *  @param array<string, Payment> $payments by invoice
     *  @param array<string, list<Notice>> $notices by invoice, newest first
     *  @param array<string, End> $ends when Paddle ended each subscription, by its reference
     *  @param ?string $coverage the first day of payments Paddle's written confirmation covers, null while Legal has recorded none */
    public function __construct(
        public array $cases,
        public array $purchases,
        public array $payments,
        public array $notices,
        public array $ends,
        public ?string $coverage,
        public string $now,
    ) {
    }

    /** @param list<Cancellation> $cases */
    public function withCases(array $cases): self
    {
        return new self($cases, $this->purchases, $this->payments, $this->notices, $this->ends, $this->coverage, $this->now);
    }

    public function with(Cancellation $case): self
    {
        return $this->withCases(Vec\map($this->cases, static fn (Cancellation $one): Cancellation => $one->id === $case->id ? $case : $one));
    }

    public function relinked(string $from, string $into): self
    {
        return new self($this->cases, $this->purchases, Dict\map($this->payments, static fn (array $payment): array => self::relink($payment, $from, $into)), $this->notices, $this->ends, $this->coverage, $this->now);
    }

    public function case(string $id): ?Cancellation
    {
        return Iter\first(Vec\filter($this->cases, static fn (Cancellation $one): bool => $one->id === $id));
    }

    public function caseOn(string $invoiceId): ?Cancellation
    {
        return Iter\first(Vec\filter($this->cases, static fn (Cancellation $one): bool => $one->invoiceId === $invoiceId && null === $one->movedTo));
    }

    public function numberOf(string $invoiceId): string
    {
        return $this->purchases[$invoiceId]['number'] ?? '';
    }

    public function noticeOn(string $invoiceId): NoticeReading
    {
        return new NoticeReading($this->purchases[$invoiceId], $this->notices[$invoiceId] ?? []);
    }

    /** @return ?Closure */
    public static function closure(Cancellation $case): ?array
    {
        $closure = $case->record['closures'][0] ?? null;

        return null === $closure || null !== $closure['reopened'] ? null : $closure;
    }

    /** @return ?Sent */
    public static function sent(Cancellation $case): ?array
    {
        return $case->record['messages'][0]['sent'];
    }

    public function endedAt(Cancellation $case): ?string
    {
        return $this->endOf($case)['at'] ?? null;
    }

    /** An end Paddle made for this request: it had the request, and the end is no move to Free the customer had scheduled. */
    public function isEndedForIt(Cancellation $case): bool
    {
        $end = $this->endOf($case);
        $handoff = $case->record['messages'][0]['handoff']['kind'];

        return null !== $end && !$end['scheduled'] && ('passed' === $handoff || 'direct' === $handoff);
    }

    public function isWrittenBefore(Cancellation $case, string $invoiceId): bool
    {
        return Iter\any($case->record['messages'], fn (array $message): bool => $this->isSentBefore($message['sent'], $invoiceId));
    }

    /** @param ?Sent $sent */
    public function isSentBefore(?array $sent, string $invoiceId): bool
    {
        return SentTime::isBefore($sent, $this->purchases[$invoiceId]['paidAt']);
    }

    /** Every other payment on the same subscription taken after the first message, or after the purchase while the sending date is not known.
     *  @return list<string> */
    public function laterCharges(Cancellation $case): array
    {
        $since = $this->owedSince($case);
        $subscription = $this->purchases[$case->invoiceId]['subscription'];

        return Vec\keys(Dict\filter($this->purchases, static fn (array $one): bool => $one['invoiceId'] !== $case->invoiceId
            && $one['subscription'] === $subscription
            && $one['paidAt'] > $since));
    }

    public function claims(Cancellation $case, string $invoiceId): bool
    {
        return Iter\contains($this->laterCharges($case), $invoiceId);
    }

    public function holderOf(string $invoiceId): ?Cancellation
    {
        $open = Vec\filter($this->cases, static fn (Cancellation $one): bool => null === self::closure($one));
        $own = Iter\first(Vec\filter($open, static fn (Cancellation $one): bool => $one->invoiceId === $invoiceId));
        $claiming = Vec\sort_by(Vec\filter($open, fn (Cancellation $one): bool => $this->claims($one, $invoiceId)), $this->owedSince(...));

        return $own ?? $claiming[0] ?? null;
    }

    public function isDueInFull(Cancellation $case): bool
    {
        return [] !== $this->othersOwed($case, $case->invoiceId);
    }

    public static function effectiveOn(Cancellation $case): ?string
    {
        return self::sent($case)['date'] ?? null;
    }

    /** @return array{on: ?string, from: ?string} the earliest refund date it answers for, and the invoice of the case it comes from when that is another */
    public function due(Cancellation $case): array
    {
        $own = self::ownDue($case);
        $earlier = null;

        foreach (Vec\keys($this->payments) as $invoiceId) {
            if ($this->holderOf($invoiceId)?->id !== $case->id) {
                continue;
            }

            foreach ($this->othersOwed($case, $invoiceId) as $other) {
                $on = self::ownDue($other);

                if (null !== $on && (null === $earlier || $on < $earlier['on'])) {
                    $earlier = ['on' => $on, 'from' => $other->invoiceId];
                }
            }
        }

        return null !== $earlier && (null === $own || $earlier['on'] < $own) ? $earlier : ['on' => $own, 'from' => null];
    }

    /** The payment as this case reads it: a refund matched to another case it is owed on counts once, on the case that shows the balance.
     *  @return Payment */
    public function readFor(Cancellation $case, string $invoiceId): array
    {
        $payment = $this->payments[$invoiceId];

        if ($this->holderOf($invoiceId)?->id !== $case->id) {
            return $payment;
        }

        return Iter\reduce($this->othersOwed($case, $invoiceId), static fn (array $held, Cancellation $other): array => self::relink($held, $other->id, $case->id), $payment);
    }

    /** @return array{look: 'none'|'requested'|'awaiting'|'declined'|'unmade'|'partly', asked: int, refunded: int} this case's own refund on a payment */
    public static function refundFor(Cancellation $case, array $payment): array
    {
        /** @var Payment $payment */
        $answers = Vec\sort_by(Vec\filter($payment['answers'], static fn (array $answer): bool => $answer['forCase'] === $case->id), static fn (array $answer): string => $answer['at']);
        $refunded = Math\sum(Vec\map(Vec\filter($answers, static fn (array $answer): bool => 'refunded' === $answer['look']), static fn (array $answer): int => $answer['cents']));
        $last = Iter\last($answers);
        $open = $payment['open'];

        return match (true) {
            null !== $open && $open['forCase'] === $case->id => ['look' => $open['look'], 'asked' => $open['cents'], 'refunded' => $refunded],
            null !== $last && 'refunded' !== $last['look'] => ['look' => $last['look'], 'asked' => $last['cents'], 'refunded' => $refunded],
            default => ['look' => $refunded > 0 ? 'partly' : 'none', 'asked' => 0, 'refunded' => $refunded],
        };
    }

    public function keptNow(Cancellation $case): int
    {
        $payment = $this->payments[$case->invoiceId];

        return Math\minva($case->record['kept']['cents'] ?? 0, Math\maxva(0, $payment['taken'] - $payment['refunded']));
    }

    public function dueBack(Cancellation $case): int
    {
        return $this->payments[$case->invoiceId]['taken'] - Math\minva($this->keptNow($case), RetainedShare::allowed($this, $case)['cents']);
    }

    /** @return list<Reason> */
    public function outstanding(Cancellation $case): array
    {
        $record = $case->record;
        $effective = self::effectiveOn($case);
        $handoff = $record['messages'][0]['handoff']['kind'];
        $left = [];

        if ($this->isWrittenBefore($case, $case->invoiceId)) {
            $left[] = self::reason('purchase', 'purchaseWrong');
        }

        if ('waiting' === $handoff || 'failed' === $handoff) {
            $left[] = self::reason('handoff', 'waiting' === $handoff ? 'handoffWaiting' : 'handoffFailed');
        }

        if (null === $record['acknowledged']) {
            $left[] = self::reason('acknowledged', 'acknowledgedNot');
        } elseif (null !== $effective && $record['acknowledged']['states'] !== $effective) {
            $left[] = self::reason('acknowledged', 'acknowledgedOther', ['states' => $record['acknowledged']['states'], 'effective' => $effective]);
        }

        if (null === $this->endedAt($case)) {
            $left[] = self::reason('ended', 'endedNot');
        }

        $left[] = $this->refundLeft($case, $case->invoiceId, $this->dueBack($case), 'refund');

        foreach ($this->laterCharges($case) as $charge) {
            $holder = $this->holderOf($charge);
            $left[] = null === $holder || $holder->id === $case->id
                ? $this->refundLeft($case, $charge, $this->payments[$charge]['taken'], 'later-' . $charge)
                : $this->leftElsewhere($charge, $holder);
        }

        $left = Vec\filter_nulls($left);

        if ([] !== $left && $this->isMissingNotice($case)) {
            $left[] = self::reason('notice', 'noticeMissing');
        }

        return $left;
    }

    public function isOpen(Cancellation $case): bool
    {
        return null === self::closure($case) && [] !== $this->outstanding($case);
    }

    /** Late is judged by the purchase's own calendar, never the buyer's clock; a time not known counts from the start of the buyer's day (Legal on sc-134204).
     *  @return ?array{day: string, said: Said} */
    public function sentDay(Cancellation $case): ?array
    {
        $sent = self::sent($case);

        if (null === $sent) {
            return null;
        }

        $zone = $this->purchases[$case->invoiceId]['zone'];
        $on = SentTime::dayIn(SentTime::instant($sent), $zone);
        $code = match (true) {
            $on === $sent['date'] => 'sameDay',
            '' === $sent['time'] => 'countsAs',
            default => 'wasDay',
        };

        return ['day' => $on, 'said' => ['code' => $code, 'params' => ['sent' => $sent['date'], 'day' => $on, 'zone' => $zone]]];
    }

    /** @return list<array{key: string, invoiceId: string, number: string, look: string, cents: int, currency: string, at: ?string, answered: bool}> */
    public function unmatched(Cancellation $case): array
    {
        return Vec\flat_map([$case->invoiceId, ...$this->laterCharges($case)], $this->unmatchedOn(...));
    }

    /** @return list<array{key: string, invoiceId: string, number: string, look: string, cents: int, currency: string, at: ?string, answered: bool}> */
    public function unmatchedOn(string $invoiceId): array
    {
        $payment = $this->payments[$invoiceId];
        $row = static fn (array $refund, ?string $at): array => [
            'key' => (string) $refund['id'],
            'invoiceId' => $payment['invoiceId'],
            'number' => $payment['number'],
            'look' => (string) $refund['look'],
            'cents' => (int) $refund['cents'],
            'currency' => $payment['currency'],
            'at' => $at,
            'answered' => null !== $at,
        ];
        $open = $payment['open'];
        $answers = Vec\filter($payment['answers'], static fn (array $answer): bool => null === $answer['forCase'] && 'unmade' !== $answer['look']);

        return [
            ...(null === $open || null !== $open['forCase'] ? [] : [$row($open, null)]),
            ...Vec\map($answers, static fn (array $answer): array => $row($answer, $answer['at'])),
        ];
    }

    /** What can be tied to a case. A mistake closure takes only what Paddle has answered, which opens it again.
     *  @return array{listed: list<array{key: string, invoiceId: string, number: string, look: string, cents: int, currency: string, at: ?string, answered: bool}>, direct: list<string>} */
    public function matchable(Cancellation $case): array
    {
        $closure = self::closure($case);

        if (null !== $closure && 'mistake' !== $closure['what']) {
            return ['listed' => [], 'direct' => []];
        }

        $its = Vec\filter([$case->invoiceId, ...$this->laterCharges($case)], function (string $invoiceId) use ($case): bool {
            $holder = $this->holderOf($invoiceId)?->id;

            return $invoiceId === $case->invoiceId || null === $holder || $holder === $case->id;
        });

        return [
            'listed' => Vec\filter(Vec\flat_map($its, $this->unmatchedOn(...)), static fn (array $one): bool => null === $closure || $one['answered']),
            'direct' => Vec\filter($its, $this->canRefund(...)),
        ];
    }

    public function canRefund(string $invoiceId): bool
    {
        $payment = $this->payments[$invoiceId];

        return null === $payment['open'] && $payment['taken'] > $payment['refunded'];
    }

    public function hasRefundUnderWay(Cancellation $case): bool
    {
        return Iter\any($this->payments, static fn (array $payment): bool => null !== $payment['open'] && $payment['open']['forCase'] === $case->id);
    }

    /** @return list<array{payment: Payment, answer: Answer}> */
    public function answersFor(Cancellation $case): array
    {
        $found = [];

        foreach ($this->payments as $payment) {
            foreach ($payment['answers'] as $answer) {
                if ($answer['forCase'] === $case->id && 'unmade' !== $answer['look']) {
                    $found[] = ['payment' => $payment, 'answer' => $answer];
                }
            }
        }

        return Vec\sort_by($found, static fn (array $one): string => $one['answer']['at']);
    }

    /** @return list<'sent'|'purchase'|'handoff'|'acknowledged'|'kept'|'proof'|'follow'|'match'|'close'|'reopen'> */
    public function acts(Cancellation $case): array
    {
        $closure = self::closure($case);
        $left = null === $closure ? Vec\map($this->outstanding($case), static fn (array $reason): string => $reason['key']) : [];
        $has = static fn (string $key): bool => Iter\contains($left, $key);
        $purchase = $this->purchases[$case->invoiceId];
        $matchable = $this->matchable($case);
        $isMoved = 'moved' === ($closure['what'] ?? null);

        return Vec\keys(Dict\filter([
            'sent' => null === $closure || 'late' === $closure['what'],
            'purchase' => !$isMoved && Iter\count($this->purchases) > 1,
            'handoff' => $has('handoff'),
            'acknowledged' => $has('acknowledged'),
            'kept' => $has('refund') && $this->canRefund($case->invoiceId),
            'proof' => $has('refund') && null === $case->record['proof'] && !$purchase['planChanged'] && !$purchase['renewal'] && RetainedShare::isCovered($purchase, $this->coverage),
            'follow' => [] !== $left,
            'match' => [] !== $matchable['listed'] || (([] !== $left || null !== $closure) && [] !== $matchable['direct']),
            'close' => [] !== $left,
            'reopen' => null !== $closure && !$isMoved,
        ], static fn (bool $offered): bool => $offered));
    }

    /** A renewal has no time to cancel of its own, except a yearly one in the UK. */
    public function hasOwnWindow(string $invoiceId): bool
    {
        $purchase = $this->purchases[$invoiceId];

        return !$purchase['renewal'] || ('uk' === $purchase['where'] && 'year' === $purchase['interval']);
    }

    private function owedSince(Cancellation $case): string
    {
        $sent = self::sent($case);

        return null === $sent ? $this->purchases[$case->invoiceId]['paidAt'] : SentTime::instant($sent);
    }

    private static function ownDue(Cancellation $case): ?string
    {
        $effective = self::effectiveOn($case);

        return null === $effective ? null : SentTime::addDays($effective, self::REFUND_DAYS);
    }

    /** @return ?End */
    private function endOf(Cancellation $case): ?array
    {
        $subscription = $this->purchases[$case->invoiceId]['subscription'];

        return null === $subscription ? null : $this->ends[$subscription] ?? null;
    }

    /** @return list<Cancellation> */
    private function othersOwed(Cancellation $case, string $invoiceId): array
    {
        return Vec\filter($this->cases, fn (Cancellation $one): bool => $one->id !== $case->id && null === self::closure($one) && $this->claims($one, $invoiceId));
    }

    private function isMissingNotice(Cancellation $case): bool
    {
        $notice = $this->noticeOn($case->invoiceId);
        $sent = $this->sentDay($case);

        return $notice->isLastDayUnknown() && (null === $sent || $sent['day'] > $notice->leastLastDay());
    }

    /** @return ?Reason */
    private function refundLeft(Cancellation $case, string $invoiceId, int $owed, string $key): ?array
    {
        $payment = $this->readFor($case, $invoiceId);
        $still = $owed - $payment['refunded'];

        if ($still <= 0) {
            return null;
        }

        $its = self::refundFor($case, $payment);
        $isAsked = 'requested' === $its['look'] || 'awaiting' === $its['look'];
        $isPurchase = $invoiceId === $case->invoiceId;
        $open = $payment['open'];

        return self::reason($key, Str\format('refund%s', Str\capitalize('partly' === $its['look'] && $isPurchase && $this->keptNow($case) > 0 ? 'short' : $its['look'])), [
            'purchase' => $isPurchase ? 1 : 0,
            'issued' => $payment['issued'],
            'currency' => $payment['currency'],
            'asked' => $its['asked'],
            'refunded' => $its['refunded'],
            'still' => $still,
            // What of it no refund is asked for yet: with one under way or declined, only the rest.
            'rest' => $isAsked || 'declined' === $its['look'] ? Math\maxva(0, $still - $its['asked']) : 0,
            'other' => null !== $open && $open['forCase'] !== $case->id ? $open['cents'] : 0,
            'undated' => !$isPurchase && null === self::effectiveOn($case) ? 1 : 0,
        ]);
    }

    /** @return ?Reason */
    private function leftElsewhere(string $charge, Cancellation $holder): ?array
    {
        $payment = $this->payments[$charge];
        $still = $payment['taken'] - $payment['refunded'];

        return $still <= 0 ? null : self::reason('later-' . $charge, 'refundElsewhere', [
            'issued' => $payment['issued'],
            'currency' => $payment['currency'],
            'still' => $still,
            'number' => $this->numberOf($holder->invoiceId),
        ]);
    }

    /** @param array<string, int|string> $params
     *  @return Reason */
    private static function reason(string $key, string $code, array $params = []): array
    {
        return ['key' => $key, 'code' => $code, 'params' => $params];
    }

    /** @param Payment $payment
     *  @return Payment */
    private static function relink(array $payment, string $from, string $into): array
    {
        $open = $payment['open'];

        if (null !== $open && $open['forCase'] === $from) {
            $open['forCase'] = $into;
        }

        return [
            ...$payment,
            'open' => $open,
            'answers' => Vec\map($payment['answers'], static fn (array $answer): array => $answer['forCase'] === $from ? [...$answer, 'forCase' => $into] : $answer),
        ];
    }
}
