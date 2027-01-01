<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use Psl\Iter;
use Psl\Vec;

/** How a case changes as messages and evidence are recorded. Nothing is dropped: what a change replaces moves into the case's history.
 *  @phpstan-import-type Closure from CancellationBook
 *  @phpstan-import-type Message from CancellationBook
 *  @phpstan-import-type Record from CancellationBook
 *  @phpstan-import-type Reopening from CancellationBook
 *  @phpstan-import-type Said from CancellationBook
 *  @phpstan-import-type Sent from CancellationBook */
final readonly class CaseEditor
{
    /** @param Message $message
     *  @return ?Message the same source message already on the case */
    public static function held(Cancellation $case, array $message): ?array
    {
        return Iter\first(Vec\filter($case->record['messages'], static fn (array $one): bool => $one['origin'] === $message['origin'] && $one['keptAt'] === $message['keptAt']));
    }

    /** @param Message $message */
    public static function withMessage(Cancellation $case, array $message): Cancellation
    {
        return null === self::held($case, $message) ? self::ledByFirst($case, [...$case->record['messages'], $message]) : $case;
    }

    /** Whether the message would lead the case once a correction puts it there.
     *  @param Message $message */
    public static function isFirstOn(Cancellation $case, array $message): bool
    {
        return self::ledWith($case, $message)->record['messages'][0] === $message;
    }

    /** An earlier message moves the case to the purchase it is for, and the case keeps its history.
     *  @param Message      $message */
    public static function movedBy(Cancellation $case, array $message, string $invoiceId, string $number, string $evidence, string $at, string $by): Cancellation
    {
        $why = ['code' => self::isFirstOn($case, $message) ? 'repeated' : 'repeatedLater', 'params' => []];

        return self::ledWith(self::withPurchase($case, $invoiceId, $number, $why, $evidence, $at, $by), $message);
    }

    /** @param Said $why */
    public static function withPurchase(Cancellation $case, string $invoiceId, string $number, array $why, string $evidence, string $at, string $by): Cancellation
    {
        $record = $case->record;
        $next = self::changed(new Cancellation($case->id, $invoiceId, $case->movedTo, $record), [
            'kept' => null,
            'proof' => null,
            'separate' => null,
            'purchaseBefore' => [[
                'invoiceId' => $case->invoiceId,
                'sent' => CancellationBook::sent($case),
                'kept' => $record['kept'],
                'proof' => $record['proof'],
                'separate' => $record['separate'],
                'why' => $why,
                'evidence' => $evidence,
                'at' => $at,
                'by' => $by,
            ], ...$record['purchaseBefore']],
        ]);

        return null === CancellationBook::closure($case) ? $next : self::reopened($next, [
            'why' => ['code' => 'purchaseCorrected', 'params' => ['number' => $number]],
            'keptAt' => self::typed($evidence),
            'at' => $at,
            'by' => $by,
        ]);
    }

    /** The destination takes every message of the first case, and what was recorded of the same cancellation where it has none of its own. */
    public static function joined(Cancellation $into, Cancellation $from): Cancellation
    {
        $next = $into;

        foreach ($from->record['messages'] as $message) {
            $next = self::withMessage($next, $message);
        }

        return self::changed($next, ['acknowledged' => $into->record['acknowledged'] ?? $from->record['acknowledged']]);
    }

    public static function moved(Cancellation $case, string $into, string $why, string $evidence, string $at, string $by): Cancellation
    {
        return new Cancellation($case->id, $case->invoiceId, $into, self::closed($case, ['what' => 'moved', 'lastDay' => null, 'legal' => null, 'reason' => $why, 'keptAt' => $evidence, 'at' => $at, 'by' => $by, 'reopened' => null])->record);
    }

    /** @param Closure $closure */
    public static function closed(Cancellation $case, array $closure): Cancellation
    {
        return self::changed($case, ['closures' => [$closure, ...$case->record['closures']]]);
    }

    /** @param Reopening $reopening */
    public static function reopened(Cancellation $case, array $reopening): Cancellation
    {
        $closures = $case->record['closures'];

        if ([] === $closures) {
            return $case;
        }

        return self::changed($case, ['closures' => [[...$closures[0], 'reopened' => $reopening], ...Vec\slice($closures, 1)]]);
    }

    /** @param Sent $sent */
    public static function redated(Cancellation $case, int $index, array $sent, string $proof, string $why, string $at, string $by): Cancellation
    {
        $messages = [];

        foreach ($case->record['messages'] as $place => $message) {
            if ($place !== $index) {
                $messages[] = $message;

                continue;
            }

            $was = $message['sent'];
            $messages[] = [
                ...$message,
                'sent' => $sent,
                'sentProof' => $proof,
                'sentBefore' => null === $was
                    ? $message['sentBefore']
                    : [['sent' => $was, 'proof' => $message['sentProof'], 'why' => $why, 'at' => $at, 'by' => $by], ...$message['sentBefore']],
            ];
        }

        return self::ledByFirst($case, $messages);
    }

    /** @param array<string, mixed> $changes */
    public static function changed(Cancellation $case, array $changes): Cancellation
    {
        /** @var Record $record */
        $record = [...$case->record, ...$changes];

        return $case->recording($record);
    }

    /** @return Said */
    public static function typed(string $words): array
    {
        return ['code' => 'typed', 'params' => ['words' => $words]];
    }

    /** Dated messages stand first, so one that dates the case leads it when the case moves.
     *  @param Message      $message */
    private static function ledWith(Cancellation $case, array $message): Cancellation
    {
        $messages = [...$case->record['messages'], $message];

        return self::ledByFirst($case, [
            ...Vec\filter($messages, static fn (array $one): bool => null !== $one['sent']),
            ...Vec\filter($messages, static fn (array $one): bool => null === $one['sent']),
        ]);
    }

    /** The earliest known message leads. One not dated yet keeps its place: a repeat never stands in for it.
     *  @param list<Message> $messages */
    private static function ledByFirst(Cancellation $case, array $messages): Cancellation
    {
        $lead = 0;

        foreach ($messages as $place => $message) {
            if (SentTime::isEarlier($message['sent'], $messages[$lead]['sent'])) {
                $lead = $place;
            }
        }

        $rest = [];

        foreach ($messages as $place => $message) {
            if ($place !== $lead) {
                $rest[] = $message;
            }
        }

        return [] === $messages ? $case : self::changed($case, ['messages' => [$messages[$lead], ...$rest]]);
    }
}
