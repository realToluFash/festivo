<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use App\Enum\NoticeEvidenceKind;
use App\Locale\Money;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Vec;

/** @phpstan-import-type Message from CancellationBook
 *  @phpstan-import-type Notice from CancellationBook
 *  @phpstan-import-type Said from CancellationBook
 *  @phpstan-import-type Sent from CancellationBook
 *
 *  @phpstan-type Form array<string, string>
 *  @phpstan-type Refusals array<string, array{0: string, 1?: array<string, int|string>}> */
final readonly class CaseChecks
{
    public const array ZONES = ['Europe/London', 'Europe/Paris', 'Europe/Madrid', 'Africa/Lagos', 'UTC'];

    public const string NOT_LISTED = 'not-listed';

    public const string OTHER = 'other';

    private const string KEY = 'validation.cancellation_';

    private const string ADJUSTMENT = '/^adj_[0-9a-z]{26}$/';

    public function __construct(
        private CancellationBook $book,
        private CancellationWording $wording,
    ) {
    }

    /** By their values: a record read back from the database holds its keys in another order.
     *  @param ?Sent $sent
     *  @param ?Sent $other */
    public static function isSame(?array $sent, ?array $other): bool
    {
        return null === $sent || null === $other
            ? $sent === $other
            : [$sent['date'], $sent['time'], $sent['zone']] === [$other['date'], $other['time'], $other['zone']];
    }

    /** @param Form $form
     *  @return ?Sent */
    public static function sent(array $form): ?array
    {
        $zone = $form['zone'] ?? '';
        $time = $form['time'] ?? '';

        return 'no' === ($form['known'] ?? '') || !self::isDay($form['date'] ?? '') || !Iter\contains(self::ZONES, $zone)
            ? null
            : ['date' => $form['date'] ?? '', 'time' => self::isTime($time) ? $time : '', 'zone' => $zone];
    }

    /** @param Form $form
     *  @return Message */
    public static function messageIn(array $form): array
    {
        $paddle = 'paddle' === ($form['origin'] ?? '');

        return [
            'origin' => $paddle ? 'paddle' : 'soirely',
            'sent' => self::sent($form),
            'sentProof' => null,
            'sentBefore' => [],
            'keptAt' => $form['keptAt'] ?? '',
            'received' => self::instant($form, 'gotDate', 'gotTime') ?? '',
            'handoff' => ['kind' => $paddle ? 'direct' : 'waiting', 'at' => null, 'why' => null],
        ];
    }

    /** @param Form $form
     *  @return ?string the instant two fields name in UTC */
    public static function instant(array $form, string $date, string $time): ?string
    {
        return self::isDay($form[$date] ?? '') && self::isTime($form[$time] ?? '') ? ($form[$date] ?? '') . 'T' . ($form[$time] ?? '') . ':00Z' : null;
    }

    /** @param Form $form
     *  @return Refusals */
    public function record(array $form): array
    {
        $message = self::messageIn($form);
        $invoiceId = $form['purchase'] ?? '';
        $isListed = Iter\contains_key($this->book->purchases, $invoiceId);
        $held = MessageFiler::heldIn($this->book, $message);
        $question = null === $held && $isListed ? MessageFiler::question($this->book, $message, $invoiceId) : null;
        $paddle = 'paddle' === ($form['origin'] ?? '');
        $found = [
            ...self::choice($form, 'origin', 'origin_blank', 'soirely', 'paddle'),
            ...(self::NOT_LISTED === $invoiceId ? ['purchase' => [self::KEY . 'unmatched']] : self::missing($form, ['purchase' => 'purchase_blank'])),
            ...($paddle ? self::choice($form, 'known', 'known_blank', 'yes', 'no') : []),
            ...($paddle && 'yes' !== ($form['known'] ?? '') ? [] : $this->sending($form, !$paddle)),
            ...self::missing($form, ['gotDate' => 'date_blank', 'gotTime' => 'time_blank', 'keptAt' => 'message_kept_blank']),
            ...(null === $question ? [] : $this->belonging($form, $question, $invoiceId)),
        ];

        if (null === $held && $isListed && self::isClear($found, 'belongs', 'date', 'time', 'zone')) {
            $found = [...$found, ...$this->order($form, $message, $invoiceId)];
        }

        $found = [...$found, ...$this->past($form, 'gotDate', 'gotTime', $found)];

        if (null !== $message['sent'] && self::isClear($found, 'date', 'time', 'zone', 'gotDate', 'gotTime') && SentTime::instant($message['sent']) > $message['received']) {
            $found['gotDate'] = [self::KEY . 'received_early'];
        }

        return $found;
    }

    /** @param Form $form
     *  @return Refusals */
    public function sentOn(Cancellation $case, array $form): array
    {
        $message = $case->record['messages'][(int) ($form['message'] ?? 0)] ?? $case->record['messages'][0];
        $found = [
            ...$this->sending($form, 'paddle' !== $message['origin']),
            ...self::missing($form, ['proof' => 'evidence_blank', ...(null === $message['sent'] ? [] : ['why' => 'change_blank'])]),
        ];
        $sent = self::sent($form);

        if (null === $sent || !self::isClear($found, 'date', 'time', 'zone')) {
            return $found;
        }

        $refusal = match (true) {
            SentTime::instant($sent) > $message['received'] => [self::KEY . 'sent_after_received', ['at' => $this->wording->at($message['received'])]],
            self::isSame($sent, $message['sent']) => [self::KEY . 'sent_same'],
            Iter\all(Vec\keys($this->book->purchases), fn (string $invoiceId): bool => $this->book->isSentBefore($sent, $invoiceId)) => [self::KEY . 'sent_before_all'],
            default => null,
        };

        return null === $refusal ? $found : [...$found, 'date' => $refusal];
    }

    /** @param Form $form
     *  @return Refusals */
    public function purchase(Cancellation $case, array $form): array
    {
        $found = self::missing($form, ['purchase' => 'purchase_blank', 'proof' => 'purchase_evidence_blank', 'why' => 'shows_blank']);
        $invoiceId = $form['purchase'] ?? '';

        if (!Iter\contains_key($this->book->purchases, $invoiceId) || $invoiceId === $case->invoiceId) {
            return ['purchase' => [self::KEY . 'purchase_blank'], ...$found];
        }

        $into = $this->book->caseOn($invoiceId);

        return match (true) {
            $this->book->isWrittenBefore($case, $invoiceId) => [...$found, 'purchase' => [self::KEY . 'purchase_later']],
            null !== $into && null !== CancellationBook::closure($into) => [...$found, 'purchase' => [self::KEY . 'purchase_closed', ['number' => $this->book->numberOf($invoiceId)]]],
            default => $found,
        };
    }

    /** @param Form $form
     *  @return Refusals */
    public function handoff(array $form): array
    {
        $found = [
            ...self::choice($form, 'how', 'how_blank', 'passed', 'failed'),
            ...self::missing($form, ['date' => 'date_blank', 'time' => 'time_blank', ...('failed' === ($form['how'] ?? '') ? ['why' => 'wrong_blank'] : [])]),
        ];

        return [...$found, ...$this->past($form, 'date', 'time', $found)];
    }

    /** @param Form $form
     *  @return Refusals */
    public function acknowledged(array $form): array
    {
        $found = [
            ...self::choice($form, 'by', 'by_blank', 'soirely', 'paddle'),
            ...self::missing($form, ['date' => 'date_blank', 'time' => 'time_blank']),
            ...self::choice($form, 'channel', 'channel_blank', 'email', 'page', 'letter'),
            ...self::missing($form, ['states' => 'states_blank']),
        ];

        return [...$found, ...$this->past($form, 'date', 'time', $found)];
    }

    /** @param Form $form
     *  @return Refusals */
    public function kept(Cancellation $case, array $form): array
    {
        return [...$this->amount($form['amount'] ?? '', $case->invoiceId, 'kept_most'), ...self::missing($form, ['evidence' => 'evidence_blank'])];
    }

    /** @param Form $form
     *  @return Refusals */
    public static function proof(array $form): array
    {
        return self::missing($form, ['information' => 'information_blank', 'request' => 'request_blank']);
    }

    /** @param Form $form
     *  @return Refusals */
    public static function followUp(array $form): array
    {
        return [...self::choice($form, 'did', 'did_blank', 'paddle', 'legal', 'buyer'), ...self::missing($form, ['keptAt' => 'kept_blank'])];
    }

    /** @param Form $form
     *  @return Refusals */
    public static function reopen(array $form): array
    {
        return self::missing($form, ['why' => 'shows_blank', 'keptAt' => 'kept_blank']);
    }

    /** @param Form $form
     *  @return Refusals */
    public function close(Cancellation $case, array $form): array
    {
        $what = $form['what'] ?? '';
        $late = 'late' === $what;
        $notice = $this->book->noticeOn($case->invoiceId);
        $needsLegal = $late && $notice->needsLegal();
        $found = [
            ...self::choice($form, 'what', 'closes_blank', 'late', 'mistake'),
            ...($late ? self::missing($form, ['lastDay' => 'last_day_blank']) : []),
            ...($needsLegal ? [...self::missing($form, ['legal' => 'legal_blank']), ...self::choice($form, 'review', 'review_blank', 'confirms', 'open')] : []),
            ...self::missing($form, ['reason' => 'reason_blank', 'keptAt' => 'decision_blank']),
        ];
        $block = Iter\contains(['late', 'mistake'], $what) ? $this->closingBlock($case, $late, $notice) : null;

        if (null !== $block) {
            $found['what'] = [self::KEY . $block];
        }

        if ($needsLegal && 'open' === ($form['review'] ?? '')) {
            $found['review'] = [self::KEY . 'review_open'];
        }

        if (!$late || isset($found['lastDay'])) {
            return $found;
        }

        $lastDay = $form['lastDay'] ?? '';
        $least = $notice->leastLastDay();
        $sent = $this->book->sentDay($case);
        $refusal = match (true) {
            null !== $sent && $sent['day'] <= $least => [self::KEY . 'in_time_least_' . self::sentKey($sent['said']), [...$this->sentWords($sent['said']), 'last' => $this->wording->day($least)]],
            $lastDay < $least => [self::KEY . 'last_day_early', ['last' => $this->wording->day($least)]],
            null !== $sent && $sent['day'] <= $lastDay => [self::KEY . 'in_time_' . self::sentKey($sent['said']), $this->sentWords($sent['said'])],
            default => null,
        };

        return null === $refusal ? $found : [...$found, 'lastDay' => $refusal];
    }

    /** @param Form $form
     *  @return Refusals */
    public function match(Cancellation $case, array $form): array
    {
        $matchable = $this->book->matchable($case);
        $which = [] === $matchable['listed'] ? self::OTHER : $form['which'] ?? '';

        if (self::OTHER !== $which) {
            return Iter\any($matchable['listed'], static fn (array $one): bool => $one['key'] === $which) ? [] : ['which' => [self::KEY . 'which_blank']];
        }

        $found = [
            ...self::choice($form, 'outcome', 'outcome_blank', 'refunded', 'declined'),
            ...self::choice($form, 'payment', 'payment_blank', ...$matchable['direct']),
        ];
        $adjustment = $form['adjustment'] ?? '';

        if (!Regex\matches($adjustment, self::ADJUSTMENT)) {
            $found['adjustment'] = [self::KEY . ('' === $adjustment ? 'adjustment_blank' : 'adjustment_like')];
        } elseif (Iter\any($this->book->payments, static fn (array $payment): bool => Iter\any($payment['answers'], static fn (array $answer): bool => $answer['adjustment'] === $adjustment))) {
            $found['adjustment'] = [self::KEY . 'adjustment_taken'];
        }

        if (isset($found['payment'])) {
            return '' === ($form['amount'] ?? '') ? [...$found, 'amount' => [self::KEY . 'amount_blank']] : $found;
        }

        return [...$found, ...$this->amount($form['amount'] ?? '', $form['payment'] ?? '', 'refund_most')];
    }

    /** @param Form $form
     * @param ?Notice $correcting
     *
     *  @return Refusals */
    public function notice(array $form, ?array $correcting, string $invoiceId): array
    {
        $kinds = null === $correcting ? NoticeEvidenceKind::first() : $correcting['kind']->corrections();
        $kind = NoticeEvidenceKind::tryFrom($form['kind'] ?? '');
        $found = [
            ...self::choice($form, 'kind', 'notice_kind_blank', ...Vec\map($kinds, static fn (NoticeEvidenceKind $one): string => $one->value)),
            ...(true === $kind?->needsDay() ? self::missing($form, ['on' => NoticeEvidenceKind::Late === $kind ? 'notice_received_blank' : 'notice_given_blank']) : []),
            ...self::missing($form, ['source' => 'notice_source_blank', 'dated' => 'notice_dated_blank', ...(null === $correcting ? [] : ['wrong' => 'notice_wrong_blank'])]),
        ];
        $today = Str\slice($this->book->now, 0, 10);

        $bought = $this->book->purchases[$invoiceId]['day'];

        if (NoticeEvidenceKind::Late === $kind && !isset($found['on'])) {
            $on = $form['on'] ?? '';
            $found = match (true) {
                $on > $today => [...$found, 'on' => [self::KEY . 'day_ahead']],
                $on < $bought => [...$found, 'on' => [self::KEY . 'notice_received_early', ['day' => $this->wording->day($bought)]]],
                default => $found,
            };
        }

        if (!isset($found['dated']) && ($form['dated'] ?? '') > $today) {
            $found['dated'] = [self::KEY . 'day_ahead'];
        }

        return $found;
    }

    public function minorOf(string $amount, string $invoiceId): ?int
    {
        return Money::minorOf($amount, $this->book->payments[$invoiceId]['currency']);
    }

    private function closingBlock(Cancellation $case, bool $late, NoticeReading $notice): ?string
    {
        return match (true) {
            $this->book->hasRefundUnderWay($case) => 'refund_under_way',
            !$late => $this->book->isEndedForIt($case) || [] !== $this->book->answersFor($case) ? 'paddle_acted' : null,
            null === CancellationBook::sent($case) => 'late_undated',
            $notice->has(NoticeEvidenceKind::LaterReported) => 'late_reported',
            $notice->isLastDayUnknown() => 'late_no_notice',
            default => null,
        };
    }

    /** @param Form $form
     *  @return Refusals */
    private function sending(array $form, bool $needsTime): array
    {
        $found = [
            ...self::missing($form, ['date' => 'sent_date_blank', ...($needsTime ? ['time' => 'sent_time_blank'] : [])]),
            ...self::choice($form, 'zone', 'zone_blank', ...self::ZONES),
        ];

        if (!$needsTime && '' !== ($form['time'] ?? '') && !self::isTime($form['time'] ?? '')) {
            $found['time'] = [self::KEY . 'sent_time_blank'];
        }

        $sent = self::sent($form);

        return [] === $found && null !== $sent && SentTime::instant($sent) > $this->book->now ? ['date' => [self::KEY . 'ahead']] : $found;
    }

    /** @param Form $form
     * @param array{choices: list<array{id: string, invoiceId: string, how: 'charge'|'own'|'moves'|'later'}>, separate: 'offered'|'refused'|'no'} $question
     *
     *  @return Refusals */
    private function belonging(array $form, array $question, string $invoiceId): array
    {
        $picked = $form['belongs'] ?? '';
        $evidence = $form['separate'] ?? '';

        if (MessageFiler::UNSURE === $picked) {
            return ['belongs' => [self::KEY . 'unsure']];
        }

        if (MessageFiler::SEPARATE === $picked && 'refused' === $question['separate']) {
            $purchase = $this->book->purchases[$invoiceId];

            return ['belongs' => [self::KEY . 'separate_refused', ['number' => $purchase['number'], 'interval' => $purchase['interval'], 'where' => 'uk' === $purchase['where'] ? 'uk' : 'other']]];
        }

        if (MessageFiler::SEPARATE === $picked && 'offered' === $question['separate']) {
            return match (true) {
                '' === $evidence => ['separate' => [self::KEY . 'evidence_blank']],
                Str\lowercase($evidence) === Str\lowercase($form['keptAt'] ?? '') => ['separate' => [self::KEY . 'separate_same']],
                default => [],
            };
        }

        $choice = Iter\first(Vec\filter($question['choices'], static fn (array $one): bool => $one['id'] === $picked));

        return match (true) {
            null === $choice => ['belongs' => [self::KEY . 'belongs_blank']],
            'moves' === $choice['how'] => self::missing($form, ['link' => 'link_blank']),
            default => [],
        };
    }

    /** @param Form    $form
     * @param Message $message
     *
     *  @return Refusals */
    private function order(array $form, array $message, string $invoiceId): array
    {
        $joined = MessageFiler::joins($this->book, $message, $invoiceId, $form['belongs'] ?? '');
        $isMoving = null !== $joined && MessageFiler::moves($this->book, $joined, $message, $invoiceId);
        $lands = null === $joined || $isMoving ? $invoiceId : $joined->invoiceId;

        if (!$this->book->isSentBefore($message['sent'], $lands)) {
            return $isMoving && $this->book->isWrittenBefore($joined, $lands)
                ? ['purchase' => [self::KEY . 'purchase_before_held', ['number' => $this->book->numberOf($joined->invoiceId)]]]
                : [];
        }

        return $lands === $invoiceId
            ? ['purchase' => [self::KEY . 'purchase_before']]
            : ['belongs' => [self::KEY . 'belongs_before', ['number' => $this->book->numberOf($lands)]]];
    }

    /** @return Refusals */
    private function amount(string $typed, string $invoiceId, string $tooMuch): array
    {
        $payment = $this->book->payments[$invoiceId];
        $cents = $this->minorOf($typed, $invoiceId);
        $most = $payment['taken'] - $payment['refunded'];

        return match (true) {
            '' === $typed => ['amount' => [self::KEY . 'amount_blank']],
            null === $cents => ['amount' => [self::KEY . 'amount_like']],
            $cents <= 0 => ['amount' => [self::KEY . 'amount_more']],
            $cents > $most => ['amount' => [self::KEY . $tooMuch, ['amount' => $this->wording->money($most, $payment['currency'])]]],
            default => [],
        };
    }

    /** @param Form $form
     * @param Refusals $found
     *
     *  @return Refusals */
    private function past(array $form, string $date, string $time, array $found): array
    {
        $at = self::instant($form, $date, $time);

        return self::isClear($found, $date, $time) && null !== $at && $at > $this->book->now ? [$date => [self::KEY . 'ahead']] : [];
    }

    /** @param Said $said */
    private static function sentKey(array $said): string
    {
        return match ($said['code']) {
            'wasDay' => 'was',
            'countsAs' => 'counts',
            default => 'same',
        };
    }

    /** @param Said $said
     *  @return array<string, string> */
    private function sentWords(array $said): array
    {
        return [
            'sent' => $this->wording->day((string) $said['params']['sent']),
            'day' => $this->wording->day((string) $said['params']['day']),
            'city' => $this->wording->city((string) $said['params']['zone']),
        ];
    }

    /** @param Refusals $found */
    private static function isClear(array $found, string ...$fields): bool
    {
        return !Iter\any($fields, static fn (string $field): bool => isset($found[$field]));
    }

    /** @param Form $form
     *  @return Refusals */
    private static function choice(array $form, string $field, string $refusal, string ...$offered): array
    {
        return Iter\contains($offered, $form[$field] ?? '') ? [] : [$field => [self::KEY . $refusal]];
    }

    /** A day or time that is not one is as good as blank: the form's own inputs cannot send it.
     * @param Form                  $form
     * @param array<string, string> $refusals
     *
     *  @return Refusals */
    private static function missing(array $form, array $refusals): array
    {
        $found = [];

        foreach ($refusals as $field => $refusal) {
            $value = $form[$field] ?? '';
            $isGiven = match ($field) {
                'date', 'gotDate', 'states', 'lastDay', 'dated', 'on' => self::isDay($value),
                'time', 'gotTime' => self::isTime($value),
                default => '' !== $value,
            };

            if (!$isGiven) {
                $found[$field] = [self::KEY . $refusal];
            }
        }

        return $found;
    }

    private static function isDay(string $value): bool
    {
        $day = DateTimeImmutable::createFromFormat('!Y-m-d', $value, new DateTimeZone('UTC'));

        return false !== $day && $day->format('Y-m-d') === $value;
    }

    private static function isTime(string $value): bool
    {
        return Regex\matches($value, '/^([01]\d|2[0-3]):[0-5]\d$/');
    }
}
