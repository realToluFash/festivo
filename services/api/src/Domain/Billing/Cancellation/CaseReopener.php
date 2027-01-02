<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use Psl\Iter;
use Psl\Vec;

/** Opens a closed case again when the record itself contradicts the closure: a refusal as late that was in time, or a mistake Paddle has acted on.
 *  @phpstan-import-type Reopening from CancellationBook */
final readonly class CaseReopener
{
    /** @return list<Cancellation> the cases that open again, as they are then */
    public static function reopening(CancellationBook $book): array
    {
        $opened = [];

        foreach ($book->cases as $case) {
            $closure = CancellationBook::closure($case);

            if (null === $closure || 'moved' === $closure['what']) {
                continue;
            }

            $found = 'mistake' === $closure['what'] ? self::paddleActed($book, $case) : self::shownInTime($book, $case, $closure['lastDay'] ?? '');

            if (null !== $found) {
                $opened[] = CaseEditor::reopened($case, [...$found, 'at' => $found['at'] > $closure['at'] ? $found['at'] : $book->now]);
            }
        }

        return $opened;
    }

    /** @return ?Reopening */
    private static function paddleActed(CancellationBook $book, Cancellation $case): ?array
    {
        $acts = Vec\map($book->answersFor($case), static fn (array $one): array => [
            'why' => ['code' => 'refunded' === $one['answer']['look'] ? 'paddleRefunded' : 'paddleDeclined', 'params' => ['cents' => $one['answer']['cents'], 'currency' => $one['payment']['currency']]],
            'keptAt' => null === $one['answer']['adjustment']
                ? ['code' => 'invoice', 'params' => ['number' => $one['payment']['number']]]
                : ['code' => 'adjustment', 'params' => ['adjustment' => $one['answer']['adjustment']]],
            'at' => $one['answer']['at'],
            'by' => $one['answer']['matchedBy'],
        ]);
        $ended = $book->endedAt($case);

        if (null !== $ended && $book->isEndedForIt($case)) {
            $acts[] = [
                'why' => ['code' => 'paddleEnded', 'params' => []],
                'keptAt' => ['code' => 'transaction', 'params' => ['transaction' => $book->purchases[$case->invoiceId]['transaction']]],
                'at' => $ended,
                'by' => null,
            ];
        }

        return Iter\first(Vec\sort_by($acts, static fn (array $act): string => $act['at']));
    }

    /** @return ?Reopening */
    private static function shownInTime(CancellationBook $book, Cancellation $case, string $lastDay): ?array
    {
        $sent = $book->sentDay($case);

        if (null === $sent || '' === $lastDay) {
            return null;
        }

        $notice = $book->noticeOn($case->invoiceId);
        $least = $notice->leastLastDay();
        $last = $least > $lastDay ? $least : $lastDay;

        if ($sent['day'] > $last && !$notice->isLastDayUnknown()) {
            return null;
        }

        $why = $sent['day'] > $last
            ? ['code' => 'noticeUnproven', 'params' => []]
            : ['code' => 'inTime.' . $sent['said']['code'], 'params' => [...$sent['said']['params'], 'lastDay' => $last]];
        $lead = $case->record['messages'][0];

        if ($sent['day'] <= $lastDay) {
            $corrected = $lead['sentBefore'][0] ?? null;

            return ['why' => $why, 'keptAt' => CaseEditor::typed($lead['sentProof'] ?? $lead['keptAt']), 'at' => $corrected['at'] ?? $book->now, 'by' => $corrected['by'] ?? null];
        }

        $entry = $notice->deciding();

        return [
            'why' => $why,
            'keptAt' => CaseEditor::typed($entry['source'] ?? $lead['keptAt']),
            'at' => $entry['at'] ?? $book->now,
            'by' => $entry['by'] ?? null,
        ];
    }
}
