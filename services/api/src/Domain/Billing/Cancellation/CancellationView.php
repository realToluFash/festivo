<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use App\Enum\NoticeEvidenceKind;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;

/** The cases as Billing shows them: facts, codes and amounts, which the client puts into words. */
final readonly class CancellationView
{
    /** @return array{purchases: list<array<string, mixed>>, cases: list<array<string, mixed>>} */
    public static function of(CancellationBook $book): array
    {
        return [
            'purchases' => Vec\map($book->purchases, static fn (array $purchase): array => [
                'invoiceId' => $purchase['invoiceId'],
                'number' => $purchase['number'],
                'plan' => $purchase['plan'],
                'interval' => $purchase['interval'],
                'from' => $purchase['from'] ?? $purchase['issued'],
                'paid' => $book->payments[$purchase['invoiceId']]['taken'],
                'currency' => $book->payments[$purchase['invoiceId']]['currency'],
            ]),
            'cases' => Vec\map($book->cases, static fn (Cancellation $case): array => self::case($book, $case)),
        ];
    }

    /** @return ?array{reads: array<string, mixed>, entries: list<array<string, mixed>>, kinds: list<string>} null for a payment that is no Solo or Agency purchase */
    public static function notice(CancellationBook $book, string $invoiceId): ?array
    {
        if (!isset($book->purchases[$invoiceId])) {
            return null;
        }

        $entries = $book->notices[$invoiceId] ?? [];
        $corrected = Vec\filter_nulls(Vec\map($entries, static fn (array $entry): ?string => $entry['corrects']));
        $values = static fn (array $kinds): array => Vec\map($kinds, static fn (NoticeEvidenceKind $kind): string => $kind->value);

        return [
            'reads' => $book->noticeOn($invoiceId)->windowWords(),
            'entries' => Vec\map($entries, static fn (array $entry): array => [
                ...$entry,
                'kind' => $entry['kind']->value,
                'superseded' => Iter\contains($corrected, $entry['id']),
                'corrections' => $values($entry['kind']->corrections()),
            ]),
            'kinds' => $values(NoticeEvidenceKind::first()),
        ];
    }

    /** @return array<string, mixed> */
    private static function case(CancellationBook $book, Cancellation $case): array
    {
        $record = $case->record;
        $closure = CancellationBook::closure($case);
        $left = null === $closure ? $book->outstanding($case) : [];
        $keys = Vec\map($left, static fn (array $reason): string => $reason['key']);
        $purchase = $book->purchases[$case->invoiceId];
        $due = $book->due($case);
        $notice = $book->noticeOn($case->invoiceId);
        $matchable = $book->matchable($case);
        $movedTo = null === $case->movedTo ? null : $book->case($case->movedTo);

        return [
            'id' => $case->id,
            'invoiceId' => $case->invoiceId,
            'number' => $purchase['number'],
            'plan' => $purchase['plan'],
            'interval' => $purchase['interval'],
            'transaction' => $purchase['transaction'],
            'subscription' => $purchase['subscription'],
            'standing' => match (true) {
                'moved' === ($closure['what'] ?? null) => 'moved',
                null !== $closure => 'closed',
                [] !== $left => 'open',
                default => 'settled',
            },
            'movedTo' => null === $movedTo ? null : $book->numberOf($movedTo->invoiceId),
            'left' => $left,
            'effective' => CancellationBook::effectiveOn($case),
            'due' => [
                'on' => $due['on'],
                'from' => null === $due['from'] ? null : $book->numberOf($due['from']),
                'overdue' => null !== $due['on'] && $due['on'] < Str\slice($book->now, 0, 10),
                'refunding' => Iter\any($keys, static fn (string $key): bool => 'refund' === $key || Str\starts_with($key, 'later-')),
            ],
            'messages' => $record['messages'],
            'separate' => $record['separate'],
            'notice' => $notice->windowWords(),
            'acknowledged' => $record['acknowledged'],
            'ended' => $book->endedAt($case),
            'kept' => null === $record['kept'] ? null : [...$record['kept'], 'now' => $book->keptNow($case)],
            'share' => null === $closure ? RetainedShare::allowed($book, $case) : null,
            'proof' => $record['proof'],
            'refund' => [
                ...self::payment($book, $case, $case->invoiceId, 'refund', $keys),
                'owed' => $book->dueBack($case) - $book->payments[$case->invoiceId]['refunded'],
            ],
            'later' => Vec\map($book->laterCharges($case), static fn (string $charge): array => self::payment($book, $case, $charge, 'later-' . $charge, $keys)),
            'purchaseBefore' => Vec\map($record['purchaseBefore'], static fn (array $before): array => [
                ...$before,
                'number' => $book->numberOf($before['invoiceId']),
                'currency' => $book->payments[$before['invoiceId']]['currency'] ?? null,
                'onCase' => $before['invoiceId'] === $case->invoiceId || $book->claims($case, $before['invoiceId']),
            ]),
            'followUps' => $record['followUps'],
            'closures' => $record['closures'],
            'acts' => $book->acts($case),
            'closing' => [
                'legal' => $notice->needsLegal(),
                'reviewedIn' => $notice->isReviewedByPurchase() ? $purchase['country'] : null,
                'unmatched' => $book->unmatched($case),
            ],
            'matching' => [
                'listed' => $matchable['listed'],
                'direct' => Vec\map($matchable['direct'], static fn (string $invoiceId): array => [
                    'invoiceId' => $invoiceId,
                    'number' => $book->numberOf($invoiceId),
                    'issued' => $book->payments[$invoiceId]['issued'],
                    'left' => $book->payments[$invoiceId]['taken'] - $book->payments[$invoiceId]['refunded'],
                    'currency' => $book->payments[$invoiceId]['currency'],
                ]),
            ],
        ];
    }

    /** @param list<string> $left
     *  @return array<string, mixed> */
    private static function payment(CancellationBook $book, Cancellation $case, string $invoiceId, string $key, array $left): array
    {
        $payment = $book->readFor($case, $invoiceId);

        return [
            'invoiceId' => $invoiceId,
            'number' => $payment['number'],
            'issued' => $payment['issued'],
            'currency' => $payment['currency'],
            'taken' => $payment['taken'],
            'refunded' => $payment['refunded'],
            'underWay' => null === $payment['open'] ? null : ['look' => $payment['open']['look'], 'cents' => $payment['open']['cents']],
            'its' => CancellationBook::refundFor($case, $payment),
            'isLeft' => Iter\contains($left, $key),
            'isShownHere' => $book->holderOf($invoiceId)?->id === $case->id,
            'adjustments' => Vec\filter_nulls(Vec\map($payment['answers'], static fn (array $answer): ?array => null === $answer['adjustment'] ? null : ['id' => $answer['adjustment'], 'declined' => 'declined' === $answer['look']])),
            'unmatched' => $book->unmatchedOn($invoiceId),
        ];
    }
}
