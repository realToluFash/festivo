<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use Psl\Iter;
use Psl\Vec;

/** Which cancellation a message belongs to: the case that already holds it, the one staff choose, or a new one.
 *  @phpstan-import-type Message from CancellationBook
 *
 *  @phpstan-type Choice array{id: string, invoiceId: string, how: 'charge'|'own'|'moves'|'later'}
 *  @phpstan-type Question array{choices: list<Choice>, separate: 'offered'|'refused'|'no'} */
final readonly class MessageFiler
{
    public const string SEPARATE = 'separate';
    public const string UNSURE = 'unsure';

    /** The case that handles the same source message, whichever purchase is chosen.
     *  @param Message $message */
    public static function heldIn(CancellationBook $book, array $message): ?Cancellation
    {
        return Iter\first(Vec\filter($book->cases, static fn (Cancellation $one): bool => null === $one->movedTo && null !== CaseEditor::held($one, $message)));
    }

    /** Asked when the payment chosen is a later charge on a case, or has no case while a later payment does.
     * @param Message $message
     *
     *  @return ?Question */
    public static function question(CancellationBook $book, array $message, string $invoiceId): ?array
    {
        $own = $book->caseOn($invoiceId);
        $purchase = $book->purchases[$invoiceId];
        $standing = Vec\filter($book->cases, static function (Cancellation $one) use ($own, $book, $purchase): bool {
            $closure = CancellationBook::closure($one);

            return $one->id !== $own?->id
                && (null === $closure || 'late' === $closure['what'])
                && $book->purchases[$one->invoiceId]['subscription'] === $purchase['subscription'];
        });
        $choice = static fn (Cancellation $one, string $how): array => ['id' => $one->id, 'invoiceId' => $one->invoiceId, 'how' => $how];
        $choices = Vec\map(Vec\filter($standing, static fn (Cancellation $one): bool => $book->claims($one, $invoiceId)), static fn (Cancellation $one): array => $choice($one, 'charge'));

        if (null === $own) {
            foreach ($standing as $one) {
                if ($book->purchases[$one->invoiceId]['paidAt'] > $purchase['paidAt']) {
                    $choices = [
                        ...Vec\filter($choices, static fn (array $listed): bool => $listed['id'] !== $one->id),
                        $choice($one, self::moves($book, $one, $message, $invoiceId) ? 'moves' : 'later'),
                    ];
                }
            }
        }

        if ([] === $choices) {
            return null;
        }

        /** @var list<Choice> $all */
        $all = null === $own ? $choices : [...$choices, $choice($own, 'own')];

        return ['choices' => $all, 'separate' => match (true) {
            null !== $own => 'no',
            $book->hasOwnWindow($invoiceId) => 'offered',
            default => 'refused',
        }];
    }

    /** Whether the message shows the case is for this earlier payment.
     *  @param Message $message */
    public static function moves(CancellationBook $book, Cancellation $case, array $message, string $invoiceId): bool
    {
        $held = CancellationBook::sent($case);

        return $book->purchases[$case->invoiceId]['paidAt'] > $book->purchases[$invoiceId]['paidAt']
            && null !== $message['sent']
            && (null === $held
                || SentTime::isEarlier($message['sent'], $held)
                || $book->isSentBefore($message['sent'], $case->invoiceId));
    }

    /** The case the message joins, null for a new one.
     *  @param Message $message */
    public static function joins(CancellationBook $book, array $message, string $invoiceId, string $belongs): ?Cancellation
    {
        $held = self::heldIn($book, $message);

        if (null !== $held) {
            return $held;
        }

        $question = self::question($book, $message, $invoiceId);

        if (null === $question) {
            return $book->caseOn($invoiceId);
        }

        return Iter\any($question['choices'], static fn (array $choice): bool => $choice['id'] === $belongs) ? $book->case($belongs) : null;
    }
}
